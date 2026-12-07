// Tasks and follow-ups (TASK-001, TASK-002, INV-23).
import { z } from "zod";
import { prisma } from "@/platform/db";
import { recordAudit } from "@/platform/audit";
import { AuthorizationError, NotFoundError, ValidationError } from "@/platform/errors";
import { calendarDate, optionalText, parseInput, requiredText } from "@/platform/validation";
import { actorOf, authorize, can, type WorkspaceContext } from "@/modules/workspace/context";
import { assertMember, requireInWorkspace } from "@/modules/crm/service";
import { fromDbDate, todayInTimeZone, toDbDate } from "@/shared/dates";
import { dueBucket, zonedDateTimeToInstant, type DueBucket } from "./domain/due";
import type { EntityRef } from "@/modules/activities/service";

const RELATED_KEY = { company: "companyId", contact: "contactId", deal: "dealId", lead: "leadId", client: "clientId" } as const;

export const taskInput = z.object({
  title: requiredText(300, "Title"),
  description: optionalText(10_000),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  dueDate: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(calendarDate.optional()),
  dueTime: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.string().regex(/^\d{2}:\d{2}$/, { error: "Use HH:MM" }).optional()),
  assigneeUserId: z
    .string()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type TaskInput = z.input<typeof taskInput>;

function dueFields(input: z.output<typeof taskInput>, timeZone: string) {
  if (input.dueTime && !input.dueDate) throw new ValidationError("Add a date for the time", { dueDate: "Required when a time is set" });
  return {
    dueDate: input.dueDate ? toDbDate(input.dueDate) : null,
    dueAt: input.dueDate && input.dueTime ? zonedDateTimeToInstant(input.dueDate, input.dueTime, timeZone) : null,
  };
}

export async function createTask(ctx: WorkspaceContext, raw: TaskInput, related?: EntityRef) {
  authorize(ctx, "tasks.manage");
  const input = parseInput(taskInput, raw);
  return prisma.$transaction(async (tx) => {
    await assertMember(tx, ctx, input.assigneeUserId);
    if (related) await requireInWorkspace(tx, ctx, related.kind, related.id);
    const task = await tx.task.create({
      data: {
        workspaceId: ctx.workspaceId,
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        ...dueFields(input, ctx.settings.timezone),
        assigneeUserId: input.assigneeUserId ?? ctx.userId,
        createdById: ctx.userId,
        ...(related ? { [RELATED_KEY[related.kind]]: related.id } : {}),
      },
    });
    if (task.assigneeUserId && task.assigneeUserId !== ctx.userId) {
      await recordAudit(tx, {
        workspaceId: ctx.workspaceId,
        actor: actorOf(ctx),
        action: "task.assigned",
        entityType: "task",
        entityId: task.id,
        summary: `Task "${task.title.slice(0, 80)}" assigned`,
      });
    }
    return task;
  });
}

export async function updateTask(ctx: WorkspaceContext, id: string, expectedVersion: number, raw: TaskInput) {
  authorize(ctx, "tasks.manage");
  const input = parseInput(taskInput, raw);
  await prisma.$transaction(async (tx) => {
    await assertMember(tx, ctx, input.assigneeUserId);
    const r = await tx.task.updateMany({
      where: { id, workspaceId: ctx.workspaceId, version: expectedVersion },
      data: {
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        ...dueFields(input, ctx.settings.timezone),
        assigneeUserId: input.assigneeUserId ?? null,
        version: { increment: 1 },
      },
    });
    if (r.count === 0) {
      if (!(await tx.task.findFirst({ where: { id, workspaceId: ctx.workspaceId } }))) throw new NotFoundError("Task not found.");
      throw new ValidationError("Someone else changed this task. Reload and try again.");
    }
  });
}

export async function setTaskStatus(ctx: WorkspaceContext, id: string, status: "OPEN" | "COMPLETED" | "CANCELLED") {
  authorize(ctx, "tasks.manage");
  const r = await prisma.task.updateMany({
    where: { id, workspaceId: ctx.workspaceId },
    data:
      status === "COMPLETED"
        ? { status, completedAt: new Date(), completedById: ctx.userId, version: { increment: 1 } }
        : { status, completedAt: null, completedById: null, version: { increment: 1 } },
  });
  if (r.count === 0) throw new NotFoundError("Task not found.");
}

/** Hard delete: creator or Admin+ (§11.10), audited. */
export async function deleteTask(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "tasks.manage");
  await prisma.$transaction(async (tx) => {
    const task = await tx.task.findFirst({ where: { id, workspaceId: ctx.workspaceId } });
    if (!task) throw new NotFoundError("Task not found.");
    if (task.createdById !== ctx.userId && !can(ctx, "crm.delete")) throw new AuthorizationError("Only the creator or an admin can delete this task.");
    await tx.task.delete({ where: { id } });
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "task.deleted",
      entityType: "task",
      entityId: id,
      summary: `Task "${task.title.slice(0, 80)}" deleted`,
    });
  });
}

const taskInclude = {
  company: { select: { id: true, name: true } },
  contact: { select: { id: true, firstName: true, lastName: true } },
  deal: { select: { id: true, title: true } },
  lead: { select: { id: true, fullName: true } },
  client: { select: { id: true, company: { select: { name: true } }, contact: { select: { firstName: true, lastName: true } } } },
} as const;

export type TaskView = Awaited<ReturnType<typeof listTasks>>["tasks"][number];

/** Tasks with due buckets computed in the viewer's time zone (TASK-002). */
export async function listTasks(
  ctx: WorkspaceContext,
  opts: { scope?: "mine" | "all"; status?: "OPEN" | "COMPLETED"; related?: EntityRef; now?: Date } = {},
) {
  authorize(ctx, "workspace.read");
  const now = opts.now ?? new Date();
  const tasks = await prisma.task.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      status: opts.status ?? "OPEN",
      ...(opts.scope === "all" ? {} : opts.related ? {} : { assigneeUserId: ctx.userId }),
      ...(opts.related ? { [RELATED_KEY[opts.related.kind]]: opts.related.id } : {}),
    },
    include: taskInclude,
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { dueAt: { sort: "asc", nulls: "last" } }, { priority: "desc" }, { createdAt: "asc" }],
    take: 500,
  });
  const viewer = { timeZone: ctx.settings.timezone, now };
  const withBuckets = tasks.map((t) => ({
    ...t,
    bucket: dueBucket({ status: t.status, dueDate: t.dueDate ? fromDbDate(t.dueDate) : null, dueAt: t.dueAt }, viewer) as DueBucket,
  }));
  return { tasks: withBuckets, today: todayInTimeZone(ctx.settings.timezone, now) };
}

export async function getTask(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "workspace.read");
  const task = await prisma.task.findFirst({ where: { id, workspaceId: ctx.workspaceId }, include: taskInclude });
  if (!task) throw new NotFoundError("Task not found.");
  return task;
}
