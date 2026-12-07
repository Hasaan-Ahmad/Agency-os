// CSV exports of CRM lists (EXPORT-001). Formula injection is neutralized:
// cells starting with = + - @ tab or CR are prefixed with an apostrophe.
import { prisma } from "@/platform/db";
import { recordAudit } from "@/platform/audit";
import { actorOf, authorize, type WorkspaceContext } from "@/modules/workspace/context";

export const EXPORT_KINDS = ["companies", "contacts", "leads", "deals"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export async function exportCsv(ctx: WorkspaceContext, kind: ExportKind): Promise<{ filename: string; csv: string }> {
  authorize(ctx, "exports.crm");
  const ws = { workspaceId: ctx.workspaceId, deletedAt: null };
  let headers: string[];
  let rows: unknown[][];
  if (kind === "companies") {
    const list = await prisma.company.findMany({ where: ws, orderBy: { name: "asc" } });
    headers = ["id", "name", "domain", "website", "industry", "size", "phone", "address", "archived_at", "created_at"];
    rows = list.map((c) => [c.id, c.name, c.domain, c.website, c.industry, c.sizeBand, c.phone, c.address, c.archivedAt, c.createdAt]);
  } else if (kind === "contacts") {
    const list = await prisma.contact.findMany({ where: ws, include: { company: { select: { name: true } } }, orderBy: { firstName: "asc" } });
    headers = ["id", "first_name", "last_name", "email", "phone", "job_title", "company", "archived_at", "created_at"];
    rows = list.map((c) => [c.id, c.firstName, c.lastName, c.email, c.phone, c.jobTitle, c.company?.name, c.archivedAt, c.createdAt]);
  } else if (kind === "leads") {
    const list = await prisma.lead.findMany({ where: ws, orderBy: { createdAt: "desc" } });
    headers = ["id", "full_name", "email", "phone", "company_name", "source", "source_detail", "status", "disqualify_reason", "created_at", "converted_at"];
    rows = list.map((l) => [l.id, l.fullName, l.email, l.phone, l.companyName, l.source, l.sourceDetail, l.status, l.disqualifyReason, l.createdAt, l.convertedAt]);
  } else {
    const list = await prisma.deal.findMany({
      where: ws,
      include: { stage: { select: { name: true } }, pipeline: { select: { name: true } }, company: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    headers = ["id", "title", "pipeline", "stage", "status", "value", "currency", "expected_close", "company", "won_at", "lost_at", "lost_reason", "archived_at", "created_at"];
    rows = list.map((d) => [
      d.id,
      d.title,
      d.pipeline.name,
      d.stage.name,
      d.status,
      d.valueAmount?.toString(),
      d.currency,
      d.expectedCloseDate?.toISOString().slice(0, 10),
      d.company?.name,
      d.wonAt,
      d.lostAt,
      d.lostReason,
      d.archivedAt,
      d.createdAt,
    ]);
  }
  await prisma.$transaction((tx) =>
    recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "export.crm",
      entityType: "export",
      summary: `Exported ${rows.length} ${kind} as CSV`,
    }),
  );
  return { filename: `${kind}-${new Date().toISOString().slice(0, 10)}.csv`, csv: toCsv(headers, rows) };
}
