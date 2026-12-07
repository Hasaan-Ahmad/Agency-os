// Leads: capture, qualify, disqualify, convert (LEAD-001..003, INV-08).
// A lead is a "who" kept apart from canonical contacts until conversion, where a
// dedupe step offers existing contacts and companies (Architecture §13.1).
import { z } from "zod";
import { prisma } from "@/platform/db";
import { recordAudit, recordOutbox } from "@/platform/audit";
import { isUniqueViolation } from "@/platform/action";
import { ConflictError, DomainRuleError, NotFoundError, ValidationError } from "@/platform/errors";
import { optionalEmail, optionalText, parseInput, requiredText, uuid } from "@/platform/validation";
import { actorOf, authorize, type WorkspaceContext } from "@/modules/workspace/context";
import { assertMember, requireInWorkspace } from "@/modules/crm/service";
import { emailDomain, isFreeMailDomain, normalizeEmail, splitFullName } from "@/modules/crm/domain/normalize";
import { createDealInTx, dealInput } from "@/modules/deals/service";
import { logSystemActivity } from "@/modules/activities/service";

export const LEAD_SOURCES = ["WEBSITE_FORM", "REFERRAL", "SOCIAL", "EVENT", "IMPORT", "MANUAL", "OTHER"] as const;

export const leadInput = z.object({
  fullName: requiredText(200, "Name"),
  email: optionalEmail,
  phone: optionalText(50),
  companyName: optionalText(200),
  source: z.enum(LEAD_SOURCES).default("MANUAL"),
  sourceDetail: optionalText(200),
  ownerUserId: z
    .string()
    .max(100)
    .optional()
    .transform((v) => (v ? v : undefined)),
  notes: optionalText(10_000),
});
export type LeadInput = z.input<typeof leadInput>;

export async function createLead(ctx: WorkspaceContext, raw: LeadInput) {
  authorize(ctx, "crm.write");
  const input = parseInput(leadInput, raw);
  return prisma.$transaction(async (tx) => {
    await assertMember(tx, ctx, input.ownerUserId);
    const lead = await tx.lead.create({
      data: {
        workspaceId: ctx.workspaceId,
        fullName: input.fullName,
        email: normalizeEmail(input.email),
        phone: input.phone ?? null,
        companyName: input.companyName ?? null,
        source: input.source,
        sourceDetail: input.sourceDetail ?? null,
        ownerUserId: input.ownerUserId ?? ctx.userId,
        notes: input.notes ?? null,
      },
    });
    await recordAudit(tx, { workspaceId: ctx.workspaceId, actor: actorOf(ctx), action: "lead.created", entityType: "lead", entityId: lead.id, summary: `Lead "${lead.fullName}" captured` });
    return lead;
  });
}

export async function updateLead(ctx: WorkspaceContext, id: string, expectedVersion: number, raw: LeadInput) {
  authorize(ctx, "crm.write");
  const input = parseInput(leadInput, raw);
  await prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findFirst({ where: { id, workspaceId: ctx.workspaceId, deletedAt: null } });
    if (!lead) throw new NotFoundError("Lead not found.");
    await assertMember(tx, ctx, input.ownerUserId);
    // INV-08: converted leads only accept note changes.
    const data =
      lead.status === "CONVERTED"
        ? { notes: input.notes ?? null, version: { increment: 1 } }
        : {
            fullName: input.fullName,
            email: normalizeEmail(input.email),
            phone: input.phone ?? null,
            companyName: input.companyName ?? null,
            source: input.source,
            sourceDetail: input.sourceDetail ?? null,
            ownerUserId: input.ownerUserId ?? null,
            notes: input.notes ?? null,
            version: { increment: 1 },
          };
    const r = await tx.lead.updateMany({ where: { id, version: expectedVersion }, data });
    if (r.count === 0) throw new ConflictError("STALE", "Someone else changed this lead. Reload and try again.");
  });
}

export async function setLeadStatus(ctx: WorkspaceContext, id: string, status: "NEW" | "WORKING" | "DISQUALIFIED", reason?: string) {
  authorize(ctx, "crm.write");
  await prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findFirst({ where: { id, workspaceId: ctx.workspaceId, deletedAt: null } });
    if (!lead) throw new NotFoundError("Lead not found.");
    if (lead.status === "CONVERTED") throw new DomainRuleError("CONVERTED", "A converted lead cannot change status.");
    const disqualifyReason = status === "DISQUALIFIED" ? reason?.trim().slice(0, 300) : null;
    if (status === "DISQUALIFIED" && !disqualifyReason) {
      throw new ValidationError("Give a reason", { reason: "Say why this lead is disqualified" });
    }
    await tx.lead.update({ where: { id }, data: { status, disqualifyReason: disqualifyReason ?? null, version: { increment: 1 } } });
    if (status === "DISQUALIFIED") {
      await recordAudit(tx, { workspaceId: ctx.workspaceId, actor: actorOf(ctx), action: "lead.disqualified", entityType: "lead", entityId: id, summary: `Lead disqualified: ${disqualifyReason}` });
    }
  });
}

export async function listLeads(ctx: WorkspaceContext, opts: { status?: "NEW" | "WORKING" | "CONVERTED" | "DISQUALIFIED" | "OPEN"; q?: string } = {}) {
  authorize(ctx, "workspace.read");
  const q = opts.q?.trim();
  return prisma.lead.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      deletedAt: null,
      ...(opts.status === "OPEN" ? { status: { in: ["NEW", "WORKING"] } } : opts.status ? { status: opts.status } : {}),
      ...(q
        ? { OR: ["fullName", "email", "companyName"].map((f) => ({ [f]: { contains: q, mode: "insensitive" as const } })) }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 500,
  });
}

export async function getLead(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "workspace.read");
  const lead = await prisma.lead.findFirst({
    where: { id, workspaceId: ctx.workspaceId, deletedAt: null },
    include: {
      convertedContact: { select: { id: true, firstName: true, lastName: true } },
      convertedCompany: { select: { id: true, name: true } },
      convertedDeal: { select: { id: true, title: true } },
    },
  });
  if (!lead) throw new NotFoundError("Lead not found.");
  return lead;
}

/** Existing contacts/companies that may be the same person or organization. */
export async function conversionMatches(ctx: WorkspaceContext, id: string) {
  const lead = await getLead(ctx, id);
  const email = normalizeEmail(lead.email);
  const domain = emailDomain(email);
  const [contacts, companies] = await Promise.all([
    prisma.$queryRaw<{ id: string; firstName: string; lastName: string | null; email: string | null; reason: string }[]>`
      SELECT id::text, "firstName", "lastName", email,
        CASE WHEN "emailNormalized" = ${email}::text THEN 'Same email' ELSE 'Similar name' END AS reason
      FROM contact
      WHERE "workspaceId" = ${ctx.workspaceId} AND "deletedAt" IS NULL
        AND ("emailNormalized" = ${email}::text
             OR similarity(coalesce("firstName", '') || ' ' || coalesce("lastName", ''), ${lead.fullName}) > 0.5)
      ORDER BY ("emailNormalized" = ${email}::text) DESC NULLS LAST LIMIT 5`,
    prisma.$queryRaw<{ id: string; name: string; domain: string | null; reason: string }[]>`
      SELECT id::text, name, domain,
        CASE WHEN domain = ${domain}::text THEN 'Same email domain' ELSE 'Similar name' END AS reason
      FROM company
      WHERE "workspaceId" = ${ctx.workspaceId} AND "deletedAt" IS NULL
        AND ((${domain}::text IS NOT NULL AND NOT ${isFreeMailDomain(domain)} AND domain = ${domain}::text)
             OR (${lead.companyName}::text IS NOT NULL AND similarity(name, ${lead.companyName ?? ""}) > 0.45))
      ORDER BY (domain = ${domain}::text) DESC NULLS LAST LIMIT 5`,
  ]);
  return { lead, contacts, companies };
}

export const convertInput = z.object({
  /** "new" or an existing contact id. */
  contact: z.union([z.literal("new"), uuid]),
  /** "new", "none" or an existing company id. */
  company: z.union([z.literal("new"), z.literal("none"), uuid]),
  createDeal: z.boolean().default(false),
  deal: dealInput.partial({ title: true }).optional(),
});
export type ConvertInput = z.input<typeof convertInput>;

/**
 * Converts a lead in one transaction (LEAD-003): links or creates the contact and
 * company, optionally opens a deal in the pipeline's first open stage, and freezes
 * the conversion links (INV-08).
 */
export async function convertLead(ctx: WorkspaceContext, id: string, raw: ConvertInput) {
  authorize(ctx, "leads.convert");
  const input = parseInput(convertInput, raw);
  try {
    return await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT status::text FROM lead WHERE id = ${id}::uuid AND "workspaceId" = ${ctx.workspaceId} AND "deletedAt" IS NULL FOR UPDATE`;
      if (locked.length === 0) throw new NotFoundError("Lead not found.");
      if (locked[0]!.status === "CONVERTED") throw new DomainRuleError("ALREADY_CONVERTED", "This lead was already converted.");
      if (locked[0]!.status === "DISQUALIFIED") throw new DomainRuleError("DISQUALIFIED", "Re-open the lead before converting it.");
      const lead = await tx.lead.findUniqueOrThrow({ where: { id } });

      let companyId: string | null = null;
      if (input.company === "new") {
        if (!lead.companyName) throw new ValidationError("The lead has no company name", { company: "Pick an existing company or none" });
        const domain = emailDomain(lead.email);
        const company = await tx.company.create({
          data: { workspaceId: ctx.workspaceId, name: lead.companyName, domain: domain && !isFreeMailDomain(domain) ? domain : null, ownerUserId: lead.ownerUserId },
        });
        companyId = company.id;
      } else if (input.company !== "none") {
        companyId = await requireInWorkspace(tx, ctx, "company", input.company);
      }

      let contactId: string;
      if (input.contact === "new") {
        const { firstName, lastName } = splitFullName(lead.fullName);
        const contact = await tx.contact.create({
          data: {
            workspaceId: ctx.workspaceId,
            firstName,
            lastName,
            email: lead.email,
            emailNormalized: normalizeEmail(lead.email),
            phone: lead.phone,
            companyId,
            ownerUserId: lead.ownerUserId,
          },
        });
        contactId = contact.id;
      } else {
        contactId = (await requireInWorkspace(tx, ctx, "contact", input.contact))!;
        if (companyId) {
          const existing = await tx.contact.findUniqueOrThrow({ where: { id: contactId }, select: { companyId: true } });
          if (!existing.companyId) await tx.contact.update({ where: { id: contactId }, data: { companyId, version: { increment: 1 } } });
        }
      }

      let dealId: string | null = null;
      if (input.createDeal) {
        const deal = await createDealInTx(
          tx,
          ctx,
          {
            ...dealInput.parse({ title: input.deal?.title || `${lead.companyName ?? lead.fullName} — opportunity` }),
            ...Object.fromEntries(Object.entries(input.deal ?? {}).filter(([, v]) => v !== undefined)),
            companyId: companyId ?? undefined,
            primaryContactId: contactId,
            ownerUserId: lead.ownerUserId ?? ctx.userId,
            leadId: lead.id,
          } as Parameters<typeof createDealInTx>[2],
          "CONVERSION",
        );
        dealId = deal.id;
      }

      await tx.lead.update({
        where: { id },
        data: {
          status: "CONVERTED",
          convertedAt: new Date(),
          convertedById: ctx.userId,
          convertedContactId: contactId,
          convertedCompanyId: companyId,
          convertedDealId: dealId,
          version: { increment: 1 },
        },
      });
      await logSystemActivity(tx, ctx, {
        subject: `Lead "${lead.fullName}" converted`,
        refs: [{ kind: "lead", id }, { kind: "contact", id: contactId }, ...(dealId ? [{ kind: "deal" as const, id: dealId }] : [])],
      });
      await recordAudit(tx, { workspaceId: ctx.workspaceId, actor: actorOf(ctx), action: "lead.converted", entityType: "lead", entityId: id, summary: `Lead "${lead.fullName}" converted` });
      await recordOutbox(tx, { workspaceId: ctx.workspaceId, type: "lead.converted", aggregateType: "lead", aggregateId: id, payload: { leadId: id, contactId, companyId, dealId } });
      return { contactId, companyId, dealId };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError("DUPLICATE", "A contact with this email or a company with this domain already exists. Choose the existing record instead.");
    }
    throw error;
  }
}
