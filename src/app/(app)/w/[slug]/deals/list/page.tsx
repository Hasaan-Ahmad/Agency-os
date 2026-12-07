import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { listDeals } from "@/modules/deals/service";
import { DealStatusBadge, Money, formatDate } from "@/components/display";
import { Card, EmptyState, Input, LinkButton, PageHeader, Table, Td, Th } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function DealListPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ status?: string; q?: string; archived?: string }>;
}) {
  const { slug } = await params;
  const { status, q, archived } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const s = status === "OPEN" || status === "WON" || status === "LOST" ? status : undefined;
  const deals = await listDeals(ctx, { status: s, q, archived: archived === "1" });
  return (
    <>
      <PageHeader
        title="All deals"
        actions={
          <>
            <LinkButton variant="secondary" href={`/w/${slug}/deals`}>
              Board
            </LinkButton>
            {ctx.permissions.has("exports.crm") ? (
              <LinkButton variant="secondary" href={`/w/${slug}/export/deals`} prefetch={false}>
                Export CSV
              </LinkButton>
            ) : null}
          </>
        }
      />
      <form className="mb-4 flex flex-wrap items-center gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search title" className="max-w-xs" aria-label="Search deals" />
        <select name="status" defaultValue={s ?? ""} className="h-10 rounded-md border border-line bg-surface px-2 text-sm" aria-label="Status">
          <option value="">Any status</option>
          <option value="OPEN">Open</option>
          <option value="WON">Won</option>
          <option value="LOST">Lost</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" name="archived" value="1" defaultChecked={archived === "1"} /> Archived
        </label>
        <button className="text-sm text-accent hover:underline" type="submit">
          Apply
        </button>
      </form>
      <Card>
        {deals.length === 0 ? (
          <EmptyState title="No deals match" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Deal</Th>
                <Th>Company</Th>
                <Th>Stage</Th>
                <Th className="text-right">Value</Th>
                <Th>Expected close</Th>
              </tr>
            </thead>
            <tbody>
              {deals.map((d) => (
                <tr key={d.id} className="hover:bg-canvas">
                  <Td>
                    <Link href={`/w/${slug}/deals/${d.id}`} className="font-medium hover:underline">
                      {d.title}
                    </Link>{" "}
                    <DealStatusBadge status={d.status} />
                  </Td>
                  <Td className="text-muted">{d.company?.name ?? "—"}</Td>
                  <Td className="text-muted">{d.stage.name}</Td>
                  <Td className="text-right">{d.valueAmount ? <Money amount={d.valueAmount.toString()} currency={d.currency} /> : <span className="text-faint">—</span>}</Td>
                  <Td className="text-muted">{formatDate(d.expectedCloseDate)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
