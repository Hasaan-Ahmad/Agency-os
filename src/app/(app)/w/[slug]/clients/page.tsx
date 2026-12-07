import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { clientDisplayName, listClients } from "@/modules/crm/service";
import { formatDate } from "@/components/display";
import { Badge, Card, EmptyState, Input, PageHeader, Table, Td, Th } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
const TONE = { ACTIVE: "positive", PAUSED: "warning", FORMER: "neutral" } as const;

export default async function ClientsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; status?: string }> }) {
  const { slug } = await params;
  const { q, status } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const s = status === "ACTIVE" || status === "PAUSED" || status === "FORMER" ? status : undefined;
  const clients = await listClients(ctx, { q, status: s });
  return (
    <>
      <PageHeader title="Clients" description="Companies or people you work for. Mark a company or contact as a client from its page." />
      <form className="mb-4 flex flex-wrap items-center gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search clients" className="max-w-xs" aria-label="Search clients" />
        <select name="status" defaultValue={s ?? ""} className="h-10 rounded-md border border-line bg-surface px-2 text-sm" aria-label="Status">
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PAUSED">Paused</option>
          <option value="FORMER">Former</option>
        </select>
        <button className="text-sm text-accent hover:underline" type="submit">
          Apply
        </button>
      </form>
      <Card>
        {clients.length === 0 ? (
          <EmptyState title="No clients yet" description="Win a deal, then mark the company as a client to track its marketing accounts here." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Client</Th>
                <Th>Status</Th>
                <Th>Since</Th>
                <Th className="text-right">Deals</Th>
                <Th className="text-right">Marketing accounts</Th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id} className="hover:bg-canvas">
                  <Td>
                    <Link href={`/w/${slug}/clients/${c.id}`} className="font-medium hover:underline">
                      {clientDisplayName(c)}
                    </Link>
                    <span className="ml-2 text-xs text-faint">{c.company ? "Company" : "Individual"}</span>
                  </Td>
                  <Td>
                    <Badge tone={TONE[c.status]}>{c.status.charAt(0) + c.status.slice(1).toLowerCase()}</Badge>
                  </Td>
                  <Td className="text-muted">{formatDate(c.clientSince)}</Td>
                  <Td className="tabular text-right">{c._count.deals}</Td>
                  <Td className="tabular text-right">{c._count.marketingAccounts}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
