// Activities and timelines (ACTIVITY-001..004, INV-19, INV-20).
import { z } from "zod";
import { prisma, type Tx } from "@/platform/db";
import { recordAudit } from "@/platform/audit";
import { AuthorizationError, DomainRuleError, NotFoundError, ValidationError } from "@/platform/errors";
import { calendarDate, optionalText, parseInput, requiredText, uuid } from "@/platform/validation";
import { actorOf, authorize, can, type WorkspaceContext } from "@/modules/workspace/context";
import { requireInWorkspace } from "@/modules/crm/service";
import { toDbDate } from "@/shared/dates";
import { zonedDateTimeToInstant } from "@/modules/tasks/domain/due";

export type EntityRef = { kind: "company" | "contact" | "deal" | "lead" | "client"; id: string };
const KEY: Record<EntityRef["kind"], "companyId" | "contactId" | "dealId" | "leadId" | "clientId"> = {
  company: "companyId",
  contact: "contactId",
  deal: "dealId",
  lead: "leadId",
  client: "clientId",
};

/**
 * Expands associations: logging on a deal also links its company and primary
 * contact (§11.7). Duplicates removed.
 */
async function expandAssociations(tx: Tx, ctx: WorkspaceContext, refs: EntityRef[]): Promise<EntityRef[]> {
  const out = new Map<string, EntityRef>();
  for (const ref of refs) {
    await requireInWorkspace(tx, ctx, ref.kind, ref.id);
    out.set(`${ref.kind}:${ref.id}`, ref);
    if (ref.kind === "deal") {
      const deal = await tx.deal.findFirst({ where: { id: ref.id, workspaceId: ctx.workspaceId }, select: { companyId: true, primaryContactId: true } });
      if (deal?.companyId) out.set(`company:${deal.companyId}`, { kind: "company", id: deal.companyId });
      if (deal?.primaryContactId) out.set(`contact:${deal.primaryContactId}`, { kind: "contact", id: deal.primaryContactId });
    }
  }
  return [...out.values()];
}

async function typeId(tx: Tx, ctx: WorkspaceContext, key: string) {
  const t = await tx.activityType.findFirst({ where: { workspaceId: ctx.workspaceId, key }, select: { id: true } });
  if (!t) throw new NotFoundError("Activity type not found.");
  return t.id;
}

/** System activities (stage changes, conversions): immutable, created by the system. */
export async function logSystemActivity(tx: Tx, ctx: WorkspaceContext, input: { subject: string; description?: string; refs: EntityRef[] }) {
  const refs = await expandAssociations(tx, ctx, input.refs);
  await tx.activity.create({
    data: {
      workspaceId: ctx.workspaceId,
      typeId: await typeId(tx, ctx, "system"),
      occurredAt: new Date(),
      subject: input.subject.slice(0, 300),
      description: input.description ?? null,
      createdById: ctx.userId,
      source: "SYSTEM",
      associations: { create: refs.map((r) => ({ [KEY[r.kind]]: r.id })) },
    },
  });
}

export const activityInput = z.object({
  typeId: uuid,
  subject: requiredText(300, "Subject"),
  description: optionalText(20_000),
  occurredAt: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/,{ error: "Enter a date and time" }),
  durationMinutes: z
    .string()
    .optional()
    .transform((v) => (v ? Number(v) : undefined))
    .pipe(z.number().int().min(0).max(10_000).optional()),
  nextActionText: optionalText(300),
  nextActionDue: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(calendarDate.optional()),
});
export type ActivityInput = z.input<typeof activityInput>;

/** "2026-12-07T10:30" typed in the workspace time zone → instant. */
function toInstant(value: string, timeZone: string): Date {
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(value)) return new Date(value);
  const [date = "", time = "00:00"] = value.split("T");
  return zonedDateTimeToInstant(date, time.slice(0, 5), timeZone);
}

export async function logActivity(ctx: WorkspaceContext, refs: EntityRef[], raw: ActivityInput) {
  authorize(ctx, "activities.log");
  const input = parseInput(activityInput, raw);
  if (refs.length === 0) throw new ValidationError("Link the activity to at least one record.");
  return prisma.$transaction(async (tx) => {
    const type = await tx.activityType.findFirst({ where: { id: input.typeId, workspaceId: ctx.workspaceId, archivedAt: null } });
    if (!type || type.key === "system") throw new ValidationError("Choose an activity type", { typeId: "Choose a type" });
    const expanded = await expandAssociations(tx, ctx, refs);
    const activity = await tx.activity.create({
      data: {
        workspaceId: ctx.workspaceId,
        typeId: type.id,
        occurredAt: toInstant(input.occurredAt, ctx.settings.timezone),
        durationMinutes: input.durationMinutes ?? null,
        subject: input.subject,
        description: input.description ?? null,
        createdById: ctx.userId,
        nextActionText: input.nextActionText ?? null,
        nextActionDue: input.nextActionDue ? toDbDate(input.nextActionDue) : null,
        associations: { create: expanded.map((r) => ({ [KEY[r.kind]]: r.id })) },
      },
    });
    // A next action with a due date becomes a follow-up task for the author (§10 tasks).
    if (input.nextActionText && input.nextActionDue) {
      const primary = refs[0]!;
      await tx.task.create({
        data: {
          workspaceId: ctx.workspaceId,
          title: input.nextActionText,
          dueDate: toDbDate(input.nextActionDue),
          assigneeUserId: ctx.userId,
          createdById: ctx.userId,
          originActivityId: activity.id,
          [KEY[primary.kind]]: primary.id,
        },
      });
    }
    return activity;
  });
}

async function loadEditable(tx: Tx, ctx: WorkspaceContext, id: string) {
  const activity = await tx.activity.findFirst({ where: { id, workspaceId: ctx.workspaceId, deletedAt: null } });
  if (!activity) throw new NotFoundError("Activity not found.");
  if (activity.source !== "USER") throw new DomainRuleError("SYSTEM_ACTIVITY", "System activities cannot be edited or deleted.");
  const own = activity.createdById === ctx.userId && can(ctx, "activities.log");
  if (!own && !can(ctx, "activities.edit_any")) throw new AuthorizationError("You can only change activities you logged.");
  return activity;
}

/** Edits keep editedAt and an audit row with the previous text (INV-19). */
export async function editActivity(ctx: WorkspaceContext, id: string, raw: { subject: string; description?: string }) {
  const input = parseInput(z.object({ subject: requiredText(300, "Subject"), description: optionalText(20_000) }), raw);
  await prisma.$transaction(async (tx) => {
    const before = await loadEditable(tx, ctx, id);
    await tx.activity.update({ where: { id }, data: { subject: input.subject, description: input.description ?? null, editedAt: new Date() } });
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "activity.edited",
      entityType: "activity",
      entityId: id,
      summary: "Activity edited",
      changes: { previousSubject: before.subject.slice(0, 300), previousDescription: before.description?.slice(0, 1000) ?? null },
    });
  });
}

/** Soft delete only (INV-19). */
export async function deleteActivity(ctx: WorkspaceContext, id: string) {
  await prisma.$transaction(async (tx) => {
    const before = await loadEditable(tx, ctx, id);
    await tx.activity.update({ where: { id }, data: { deletedAt: new Date() } });
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "activity.deleted",
      entityType: "activity",
      entityId: id,
      summary: `Activity "${before.subject.slice(0, 80)}" deleted`,
    });
  });
}

/** Timeline for one record, newest first. */
export async function getTimeline(ctx: WorkspaceContext, ref: EntityRef, take = 100) {
  authorize(ctx, "workspace.read");
  return prisma.activity.findMany({
    where: { workspaceId: ctx.workspaceId, deletedAt: null, associations: { some: { [KEY[ref.kind]]: ref.id } } },
    include: { type: { select: { key: true, label: true } } },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    take,
  });
}

export async function listRecentActivities(ctx: WorkspaceContext, take = 20) {
  authorize(ctx, "workspace.read");
  return prisma.activity.findMany({
    where: { workspaceId: ctx.workspaceId, deletedAt: null },
    include: {
      type: { select: { key: true, label: true } },
      associations: {
        include: {
          company: { select: { id: true, name: true } },
          contact: { select: { id: true, firstName: true, lastName: true } },
          deal: { select: { id: true, title: true } },
          lead: { select: { id: true, fullName: true } },
        },
      },
    },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    take,
  });
}

// ─── Activity types (ACTIVITY-004) ─────────────────────────────────────────

export async function listActivityTypes(ctx: WorkspaceContext, opts: { includeArchived?: boolean } = {}) {
  authorize(ctx, "workspace.read");
  return prisma.activityType.findMany({
    where: { workspaceId: ctx.workspaceId, ...(opts.includeArchived ? {} : { archivedAt: null }) },
    orderBy: [{ isSystem: "desc" }, { label: "asc" }],
  });
}

export async function createActivityType(ctx: WorkspaceContext, raw: { label: string }) {
  authorize(ctx, "activity_types.configure");
  const { label } = parseInput(z.object({ label: requiredText(60, "Name") }), raw);
  const key = `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "type"}`;
  await prisma.$transaction(async (tx) => {
    if (await tx.activityType.findFirst({ where: { workspaceId: ctx.workspaceId, key } })) {
      throw new ValidationError("A type with this name exists", { label: "Already exists" });
    }
    const t = await tx.activityType.create({ data: { workspaceId: ctx.workspaceId, key, label } });
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "activity_type.created",
      entityType: "activity_type",
      entityId: t.id,
      summary: `Activity type "${label}" added`,
    });
  });
}

export async function setActivityTypeArchived(ctx: WorkspaceContext, id: string, archived: boolean) {
  authorize(ctx, "activity_types.configure");
  const t = await prisma.activityType.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
  if (!t) throw new NotFoundError();
  if (t.isSystem) throw new DomainRuleError("SYSTEM_TYPE", "Built-in activity types cannot be archived.");
  await prisma.activityType.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
}
