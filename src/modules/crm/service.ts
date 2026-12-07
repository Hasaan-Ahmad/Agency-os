// CRM records: companies, contacts, clients (CRM-001..003, CRM-005).
// Every query is scoped by ctx.workspaceId; foreign ids resolve to "not found".
import { z } from "zod";
import { prisma, type Tx } from "@/platform/db";
import { recordAudit, recordOutbox } from "@/platform/audit";
import { isUniqueViolation } from "@/platform/action";
import { ConflictError, DomainRuleError, NotFoundError, ValidationError } from "@/platform/errors";
import { calendarDate, optionalEmail, optionalText, parseInput, requiredText, uuid } from "@/platform/validation";
import { actorOf, authorize, type WorkspaceContext } from "@/modules/workspace/context";
import { toDbDate } from "@/shared/dates";
import { contactName, normalizeDomain, normalizeEmail } from "./domain/normalize";

const optionalUuid = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(uuid.optional());

/** Optional member id; must belong to the workspace. */
const optionalUserId = z
  .string()
  .max(100)
  .optional()
  .transform((v) => (v ? v : undefined));

export async function assertMember(tx: Tx | typeof prisma, ctx: WorkspaceContext, userId: string | undefined | null) {
  if (!userId) return null;
  const m = await tx.member.findFirst({ where: { organizationId: ctx.workspaceId, userId }, select: { id: true } });
  if (!m) throw new ValidationError("Choose a member of this workspace", { ownerUserId: "Not a member of this workspace" });
  return userId;
}

/** Loads a record id from this workspace or throws "not found" (never reveals other workspaces). */
export async function requireInWorkspace(
  tx: Tx | typeof prisma,
  ctx: WorkspaceContext,
  kind: "company" | "contact" | "client" | "deal" | "lead",
  id: string | null | undefined,
) {
  if (!id) return null;
  const where = { id, workspaceId: ctx.workspaceId };
  const found =
    kind === "company"
      ? await tx.company.findFirst({ where: { ...where, deletedAt: null }, select: { id: true } })
      : kind === "contact"
        ? await tx.contact.findFirst({ where: { ...where, deletedAt: null }, select: { id: true } })
        : kind === "client"
          ? await tx.client.findFirst({ where, select: { id: true } })
          : kind === "deal"
            ? await tx.deal.findFirst({ where: { ...where, deletedAt: null }, select: { id: true } })
            : await tx.lead.findFirst({ where: { ...where, deletedAt: null }, select: { id: true } });
  if (!found) throw new NotFoundError(`${kind[0]!.toUpperCase()}${kind.slice(1)} not found.`);
  return found.id;
}

function containsQ(q: string | undefined, fields: string[]) {
  const term = q?.trim();
  if (!term) return {};
  return { OR: fields.map((f) => ({ [f]: { contains: term, mode: "insensitive" as const } })) };
}

// ─── Companies ─────────────────────────────────────────────────────────────

export const companyInput = z.object({
  name: requiredText(200, "Name"),
  website: optionalText(300),
  domain: optionalText(253),
  industry: optionalText(100),
  sizeBand: optionalText(50),
  phone: optionalText(50),
  address: optionalText(500),
  ownerUserId: optionalUserId,
  notes: optionalText(10_000),
});
export type CompanyInput = z.input<typeof companyInput>;

function companyData(input: z.output<typeof companyInput>) {
  const domain = normalizeDomain(input.domain ?? input.website);
  if ((input.domain || input.website) && input.domain && !domain) {
    throw new ValidationError("Invalid domain", { domain: "Enter a domain like acme.com" });
  }
  return {
    name: input.name,
    website: input.website ?? null,
    domain,
    industry: input.industry ?? null,
    sizeBand: input.sizeBand ?? null,
    phone: input.phone ?? null,
    address: input.address ?? null,
    ownerUserId: input.ownerUserId ?? null,
    notes: input.notes ?? null,
  };
}

function duplicateDomain(error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new ConflictError("DUPLICATE_DOMAIN", "A company with this domain already exists in this workspace.");
  }
  throw error;
}

export async function listCompanies(ctx: WorkspaceContext, opts: { q?: string; archived?: boolean; take?: number } = {}) {
  authorize(ctx, "workspace.read");
  return prisma.company.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      deletedAt: null,
      archivedAt: opts.archived ? { not: null } : null,
      ...containsQ(opts.q, ["name", "domain", "industry"]),
    },
    include: { _count: { select: { contacts: { where: { deletedAt: null } }, deals: { where: { deletedAt: null } } } }, client: { select: { id: true, status: true } } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: Math.min(opts.take ?? 200, 1000),
  });
}

export async function getCompany(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "workspace.read");
  const company = await prisma.company.findFirst({
    where: { id, workspaceId: ctx.workspaceId, deletedAt: null },
    include: {
      contacts: { where: { deletedAt: null }, orderBy: { firstName: "asc" } },
      client: true,
      deals: { where: { deletedAt: null }, include: { stage: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!company) throw new NotFoundError("Company not found.");
  return company;
}

/** Possible duplicates by exact domain or similar name (warnings only — INV-09). */
export async function findCompanyDuplicates(ctx: WorkspaceContext, name: string, domain: string | null, excludeId?: string) {
  authorize(ctx, "workspace.read");
  const rows = await prisma.$queryRaw<{ id: string; name: string; domain: string | null }[]>`
    SELECT id::text, name, domain FROM company
    WHERE "workspaceId" = ${ctx.workspaceId} AND "deletedAt" IS NULL
      AND (${excludeId ?? null}::text IS NULL OR id::text <> ${excludeId ?? null}::text)
      AND ((${domain}::text IS NOT NULL AND domain = ${domain}::text) OR similarity(name, ${name}) > 0.45)
    ORDER BY similarity(name, ${name}) DESC LIMIT 5`;
  return rows;
}

export async function createCompany(ctx: WorkspaceContext, raw: CompanyInput) {
  authorize(ctx, "crm.write");
  const input = parseInput(companyInput, raw);
  const data = companyData(input);
  try {
    return await prisma.$transaction(async (tx) => {
      await assertMember(tx, ctx, data.ownerUserId);
      const company = await tx.company.create({ data: { ...data, workspaceId: ctx.workspaceId } });
      await recordAudit(tx, {
        workspaceId: ctx.workspaceId,
        actor: actorOf(ctx),
        action: "company.created",
        entityType: "company",
        entityId: company.id,
        summary: `Company "${company.name}" created`,
      });
      return company;
    });
  } catch (error) {
    duplicateDomain(error);
  }
}

export async function updateCompany(ctx: WorkspaceContext, id: string, expectedVersion: number, raw: CompanyInput) {
  authorize(ctx, "crm.write");
  const input = parseInput(companyInput, raw);
  const data = companyData(input);
  try {
    return await prisma.$transaction(async (tx) => {
      await assertMember(tx, ctx, data.ownerUserId);
      const updated = await tx.company.updateMany({
        where: { id, workspaceId: ctx.workspaceId, deletedAt: null, version: expectedVersion },
        data: { ...data, version: { increment: 1 } },
      });
      if (updated.count === 0) {
        await getCompany(ctx, id);
        throw new ConflictError("STALE", "Someone else changed this company. Reload and try again.");
      }
      await recordAudit(tx, {
        workspaceId: ctx.workspaceId,
        actor: actorOf(ctx),
        action: "company.updated",
        entityType: "company",
        entityId: id,
        summary: `Company "${data.name}" updated`,
      });
    });
  } catch (error) {
    duplicateDomain(error);
  }
}

// ─── Contacts ──────────────────────────────────────────────────────────────

export const contactInput = z.object({
  firstName: requiredText(100, "First name"),
  lastName: optionalText(100),
  email: optionalEmail,
  phone: optionalText(50),
  jobTitle: optionalText(150),
  companyId: optionalUuid,
  ownerUserId: optionalUserId,
  notes: optionalText(10_000),
});
export type ContactInput = z.input<typeof contactInput>;

function duplicateEmail(error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new ConflictError("DUPLICATE_EMAIL", "A contact with this email already exists in this workspace.");
  }
  throw error;
}

export async function listContacts(ctx: WorkspaceContext, opts: { q?: string; archived?: boolean; companyId?: string; take?: number } = {}) {
  authorize(ctx, "workspace.read");
  return prisma.contact.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      deletedAt: null,
      archivedAt: opts.archived ? { not: null } : null,
      ...(opts.companyId ? { companyId: opts.companyId } : {}),
      ...containsQ(opts.q, ["firstName", "lastName", "email", "jobTitle"]),
    },
    include: { company: { select: { id: true, name: true } }, client: { select: { id: true } } },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
    take: Math.min(opts.take ?? 200, 1000),
  });
}

export async function getContact(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "workspace.read");
  const contact = await prisma.contact.findFirst({
    where: { id, workspaceId: ctx.workspaceId, deletedAt: null },
    include: {
      company: true,
      client: true,
      deals: { where: { deletedAt: null }, include: { stage: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!contact) throw new NotFoundError("Contact not found.");
  return contact;
}

export async function createContactInTx(tx: Tx, ctx: WorkspaceContext, input: z.output<typeof contactInput>) {
  await requireInWorkspace(tx, ctx, "company", input.companyId);
  await assertMember(tx, ctx, input.ownerUserId);
  const contact = await tx.contact.create({
    data: {
      workspaceId: ctx.workspaceId,
      firstName: input.firstName,
      lastName: input.lastName ?? null,
      email: input.email ?? null,
      emailNormalized: normalizeEmail(input.email),
      phone: input.phone ?? null,
      jobTitle: input.jobTitle ?? null,
      companyId: input.companyId ?? null,
      ownerUserId: input.ownerUserId ?? null,
      notes: input.notes ?? null,
    },
  });
  await recordAudit(tx, {
    workspaceId: ctx.workspaceId,
    actor: actorOf(ctx),
    action: "contact.created",
    entityType: "contact",
    entityId: contact.id,
    summary: `Contact "${contactName(contact)}" created`,
  });
  return contact;
}

export async function createContact(ctx: WorkspaceContext, raw: ContactInput) {
  authorize(ctx, "crm.write");
  const input = parseInput(contactInput, raw);
  try {
    return await prisma.$transaction((tx) => createContactInTx(tx, ctx, input));
  } catch (error) {
    duplicateEmail(error);
  }
}

export async function updateContact(ctx: WorkspaceContext, id: string, expectedVersion: number, raw: ContactInput) {
  authorize(ctx, "crm.write");
  const input = parseInput(contactInput, raw);
  try {
    await prisma.$transaction(async (tx) => {
      await requireInWorkspace(tx, ctx, "company", input.companyId);
      await assertMember(tx, ctx, input.ownerUserId);
      const updated = await tx.contact.updateMany({
        where: { id, workspaceId: ctx.workspaceId, deletedAt: null, version: expectedVersion },
        data: {
          firstName: input.firstName,
          lastName: input.lastName ?? null,
          email: input.email ?? null,
          emailNormalized: normalizeEmail(input.email),
          phone: input.phone ?? null,
          jobTitle: input.jobTitle ?? null,
          companyId: input.companyId ?? null,
          ownerUserId: input.ownerUserId ?? null,
          notes: input.notes ?? null,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        await getContact(ctx, id);
        throw new ConflictError("STALE", "Someone else changed this contact. Reload and try again.");
      }
      await recordAudit(tx, {
        workspaceId: ctx.workspaceId,
        actor: actorOf(ctx),
        action: "contact.updated",
        entityType: "contact",
        entityId: id,
        summary: `Contact "${contactName(input)}" updated`,
      });
    });
  } catch (error) {
    duplicateEmail(error);
  }
}

// ─── Archive and delete (companies, contacts) ──────────────────────────────

export async function setArchived(ctx: WorkspaceContext, kind: "company" | "contact", id: string, archived: boolean) {
  authorize(ctx, "crm.archive");
  await prisma.$transaction(async (tx) => {
    const where = { id, workspaceId: ctx.workspaceId, deletedAt: null };
    const data = { archivedAt: archived ? new Date() : null, version: { increment: 1 } };
    const r = kind === "company" ? await tx.company.updateMany({ where, data }) : await tx.contact.updateMany({ where, data });
    if (r.count === 0) throw new NotFoundError();
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: `${kind}.${archived ? "archived" : "unarchived"}`,
      entityType: kind,
      entityId: id,
      summary: `${kind === "company" ? "Company" : "Contact"} ${archived ? "archived" : "restored from archive"}`,
    });
  });
}

/** Soft delete (Admin+). Purged by maintenance after 30 days (§11.10). */
export async function softDelete(ctx: WorkspaceContext, kind: "company" | "contact", id: string) {
  authorize(ctx, "crm.delete");
  await prisma.$transaction(async (tx) => {
    const where = { id, workspaceId: ctx.workspaceId, deletedAt: null };
    const client = await tx.client.findFirst({ where: kind === "company" ? { companyId: id } : { contactId: id } });
    if (client) throw new DomainRuleError("IS_CLIENT", "This record is a client. Mark the client as former instead of deleting it.");
    const data = { deletedAt: new Date(), version: { increment: 1 } };
    const r = kind === "company" ? await tx.company.updateMany({ where, data }) : await tx.contact.updateMany({ where, data });
    if (r.count === 0) throw new NotFoundError();
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: `${kind}.deleted`,
      entityType: kind,
      entityId: id,
      summary: `${kind === "company" ? "Company" : "Contact"} deleted (restorable for 30 days)`,
    });
  });
}

// ─── Clients (INV-07) ──────────────────────────────────────────────────────

export const clientInput = z.object({
  status: z.enum(["ACTIVE", "PAUSED", "FORMER"]).default("ACTIVE"),
  clientSince: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(calendarDate.optional()),
  accountManagerUserId: optionalUserId,
  notes: optionalText(10_000),
});

export async function markAsClient(
  ctx: WorkspaceContext,
  party: { companyId?: string; contactId?: string },
  raw: z.input<typeof clientInput> = {},
) {
  authorize(ctx, "crm.write");
  const input = parseInput(clientInput, raw);
  if (Boolean(party.companyId) === Boolean(party.contactId)) {
    throw new ValidationError("A client is either a company or an individual contact.");
  }
  try {
    return await prisma.$transaction(async (tx) => {
      await requireInWorkspace(tx, ctx, "company", party.companyId);
      await requireInWorkspace(tx, ctx, "contact", party.contactId);
      await assertMember(tx, ctx, input.accountManagerUserId);
      if (party.contactId) {
        // INV-07: an individual client must not duplicate an existing company client.
        const contact = await tx.contact.findFirstOrThrow({ where: { id: party.contactId }, select: { companyId: true } });
        if (contact.companyId) {
          const companyClient = await tx.client.findFirst({ where: { companyId: contact.companyId } });
          if (companyClient) {
            throw new DomainRuleError("COMPANY_IS_CLIENT", "This contact's company is already a client. Work with the company client instead.");
          }
        }
      }
      const client = await tx.client.create({
        data: {
          workspaceId: ctx.workspaceId,
          companyId: party.companyId ?? null,
          contactId: party.contactId ?? null,
          status: input.status,
          clientSince: input.clientSince ? toDbDate(input.clientSince) : new Date(new Date().toISOString().slice(0, 10)),
          accountManagerUserId: input.accountManagerUserId ?? null,
          notes: input.notes ?? null,
        },
      });
      await recordAudit(tx, {
        workspaceId: ctx.workspaceId,
        actor: actorOf(ctx),
        action: "client.created",
        entityType: "client",
        entityId: client.id,
        summary: "Client relationship created",
      });
      await recordOutbox(tx, {
        workspaceId: ctx.workspaceId,
        type: "client.created",
        aggregateType: "client",
        aggregateId: client.id,
        payload: { clientId: client.id },
      });
      return client;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ConflictError("ALREADY_CLIENT", "This record is already a client.");
    throw error;
  }
}

export async function updateClient(ctx: WorkspaceContext, id: string, raw: z.input<typeof clientInput>) {
  authorize(ctx, "crm.write");
  const input = parseInput(clientInput, raw);
  await prisma.$transaction(async (tx) => {
    await assertMember(tx, ctx, input.accountManagerUserId);
    const r = await tx.client.updateMany({
      where: { id, workspaceId: ctx.workspaceId },
      data: {
        status: input.status,
        clientSince: input.clientSince ? toDbDate(input.clientSince) : undefined,
        accountManagerUserId: input.accountManagerUserId ?? null,
        notes: input.notes ?? null,
      },
    });
    if (r.count === 0) throw new NotFoundError("Client not found.");
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "client.updated",
      entityType: "client",
      entityId: id,
      summary: `Client status: ${input.status.toLowerCase()}`,
    });
  });
}

export function clientDisplayName(client: {
  company: { name: string } | null;
  contact: { firstName: string; lastName: string | null } | null;
}): string {
  return client.company?.name ?? (client.contact ? contactName(client.contact) : "Client");
}

export async function listClients(ctx: WorkspaceContext, opts: { status?: "ACTIVE" | "PAUSED" | "FORMER"; q?: string } = {}) {
  authorize(ctx, "workspace.read");
  const q = opts.q?.trim();
  return prisma.client.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      ...(opts.status ? { status: opts.status } : {}),
      ...(q
        ? {
            OR: [
              { company: { name: { contains: q, mode: "insensitive" } } },
              { contact: { firstName: { contains: q, mode: "insensitive" } } },
              { contact: { lastName: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    include: {
      company: { select: { id: true, name: true, domain: true } },
      contact: { select: { id: true, firstName: true, lastName: true, email: true } },
      _count: { select: { deals: { where: { deletedAt: null } }, marketingAccounts: { where: { archivedAt: null } } } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 500,
  });
}

export async function getClient(ctx: WorkspaceContext, id: string) {
  authorize(ctx, "workspace.read");
  const client = await prisma.client.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
    include: {
      company: { include: { contacts: { where: { deletedAt: null } } } },
      contact: true,
      deals: { where: { deletedAt: null }, include: { stage: true }, orderBy: { createdAt: "desc" } },
      marketingAccounts: { where: { archivedAt: null }, orderBy: { name: "asc" } },
    },
  });
  if (!client) throw new NotFoundError("Client not found.");
  return client;
}
