// Global search (SEARCH-001). Filters by workspace BEFORE ranking and limits (§12.4).
import { prisma } from "@/platform/db";
import { authorize, type WorkspaceContext } from "@/modules/workspace/context";

export type SearchHit = { kind: "company" | "contact" | "lead" | "deal" | "task"; id: string; title: string; subtitle: string | null };

export async function search(ctx: WorkspaceContext, raw: string, limitPerKind = 8): Promise<SearchHit[]> {
  authorize(ctx, "workspace.read");
  const q = raw.trim().slice(0, 100);
  if (q.length < 2) return [];
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const ws = ctx.workspaceId;
  const [companies, contacts, leads, deals, tasks] = await Promise.all([
    prisma.$queryRaw<{ id: string; title: string; subtitle: string | null }[]>`
      SELECT id::text, name AS title, domain AS subtitle FROM company
      WHERE "workspaceId" = ${ws} AND "deletedAt" IS NULL AND (name ILIKE ${like} OR domain ILIKE ${like} OR similarity(name, ${q}) > 0.3)
      ORDER BY similarity(name, ${q}) DESC, name LIMIT ${limitPerKind}`,
    prisma.$queryRaw<{ id: string; title: string; subtitle: string | null }[]>`
      SELECT id::text, trim("firstName" || ' ' || coalesce("lastName", '')) AS title, email AS subtitle FROM contact
      WHERE "workspaceId" = ${ws} AND "deletedAt" IS NULL
        AND ((coalesce("firstName", '') || ' ' || coalesce("lastName", '') || ' ' || coalesce(email, '')) ILIKE ${like}
             OR similarity(coalesce("firstName", '') || ' ' || coalesce("lastName", ''), ${q}) > 0.3)
      ORDER BY similarity(coalesce("firstName", '') || ' ' || coalesce("lastName", ''), ${q}) DESC LIMIT ${limitPerKind}`,
    prisma.$queryRaw<{ id: string; title: string; subtitle: string | null }[]>`
      SELECT id::text, "fullName" AS title, coalesce("companyName", email) AS subtitle FROM lead
      WHERE "workspaceId" = ${ws} AND "deletedAt" IS NULL
        AND ((coalesce("fullName", '') || ' ' || coalesce(email, '') || ' ' || coalesce("companyName", '')) ILIKE ${like}
             OR similarity("fullName", ${q}) > 0.3)
      ORDER BY similarity("fullName", ${q}) DESC LIMIT ${limitPerKind}`,
    prisma.$queryRaw<{ id: string; title: string; subtitle: string | null }[]>`
      SELECT id::text, title, status::text AS subtitle FROM deal
      WHERE "workspaceId" = ${ws} AND "deletedAt" IS NULL AND (title ILIKE ${like} OR similarity(title, ${q}) > 0.3)
      ORDER BY similarity(title, ${q}) DESC LIMIT ${limitPerKind}`,
    prisma.$queryRaw<{ id: string; title: string; subtitle: string | null }[]>`
      SELECT id::text, title, status::text AS subtitle FROM task
      WHERE "workspaceId" = ${ws} AND title ILIKE ${like}
      ORDER BY "createdAt" DESC LIMIT ${limitPerKind}`,
  ]);
  return [
    ...companies.map((r) => ({ kind: "company" as const, ...r })),
    ...contacts.map((r) => ({ kind: "contact" as const, ...r })),
    ...leads.map((r) => ({ kind: "lead" as const, ...r })),
    ...deals.map((r) => ({ kind: "deal" as const, ...r })),
    ...tasks.map((r) => ({ kind: "task" as const, ...r })),
  ];
}
