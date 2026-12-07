import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { listLeads } from "@/modules/leads/service";
import { LEAD_SOURCE_LABEL, LeadStatusBadge, formatDate } from "@/components/display";
import { Card, EmptyState, Input, LinkButton, PageHeader, Table, Td, Th } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
const FILTERS = [
  ["OPEN", "Open"],
  ["CONVERTED", "Converted"],
  ["DISQUALIFIED", "Disqualified"],
  ["ALL", "All"],
] as const;

export default async function LeadsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; status?: string }> }) {
  const { slug } = await params;
  const { q, status = "OPEN" } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const filter = FILTERS.some(([k]) => k === status) ? status : "OPEN";
  const leads = await listLeads(ctx, { q, status: filter === "ALL" ? undefined : (filter as "OPEN") });
  const canWrite = ctx.permissions.has("crm.write");
  return (
    <>
      <PageHeader
        title="Leads"
        description="New enquiries before they become contacts and deals."
        actions={
          <>
            {ctx.permissions.has("exports.crm") ? (
              <LinkButton variant="secondary" href={`/w/${slug}/export/leads`} prefetch={false}>
                Export CSV
              </LinkButton>
            ) : null}
            {canWrite ? <LinkButton href={`/w/${slug}/leads/new`}>New lead</LinkButton> : null}
          </>
        }
      />
      <nav aria-label="Lead status" className="mb-3 flex flex-wrap gap-1.5">
        {FILTERS.map(([key, label]) => (
          <Link
            key={key}
            href={`/w/${slug}/leads?status=${key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            aria-current={key === filter ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-xs ${key === filter ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:bg-surface"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <form className="mb-4 flex gap-2" role="search">
        <input type="hidden" name="status" value={filter} />
        <Input name="q" defaultValue={q} placeholder="Search name, email or company" className="max-w-xs" aria-label="Search leads" />
        <button className="text-sm text-accent hover:underline" type="submit">
          Search
        </button>
      </form>
      <Card>
        {leads.length === 0 ? (
          <EmptyState
            title={q ? "No matching leads" : "No leads here"}
            description="Capture enquiries from your website, referrals or events."
            action={canWrite && !q ? <LinkButton href={`/w/${slug}/leads/new`}>Add lead</LinkButton> : null}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Company</Th>
                <Th>Source</Th>
                <Th>Status</Th>
                <Th>Captured</Th>
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} className="hover:bg-canvas">
                  <Td>
                    <Link href={`/w/${slug}/leads/${l.id}`} className="font-medium hover:underline">
                      {l.fullName}
                    </Link>
                    {l.email ? <div className="text-xs text-muted">{l.email}</div> : null}
                  </Td>
                  <Td className="text-muted">{l.companyName ?? "—"}</Td>
                  <Td className="text-muted">{LEAD_SOURCE_LABEL[l.source]}</Td>
                  <Td>
                    <LeadStatusBadge status={l.status} />
                  </Td>
                  <Td className="text-muted">{formatDate(l.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
