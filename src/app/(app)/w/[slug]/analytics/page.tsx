import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { getOverview } from "@/modules/analytics/service";
import { clientDisplayName, listClients } from "@/modules/crm/service";
import { formatDate } from "@/components/display";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { OverviewBody } from "./overview";
import { parseFilters, toQuery, type AnalyticsSearch } from "./filters";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<AnalyticsSearch> }) {
  const { slug } = await params;
  const f = parseFilters(await searchParams);
  const ctx = await requireWorkspace(slug);
  const [data, clients] = await Promise.all([getOverview(ctx, f), listClients(ctx)]);
  const canManage = ctx.permissions.has("analytics.accounts.manage");
  const names = new Map(data.accounts.map((a) => [a.id, a.name]));

  return (
    <>
      <PageHeader
        title="Marketing analytics"
        description={`${formatDate(data.range.start)} – ${formatDate(data.range.end)} compared with the ${f.days} days before. Complete days only, in ${ctx.settings.timezone}.`}
        actions={
          <>
            {ctx.permissions.has("imports.run") ? (
              <LinkButton variant="secondary" href={`/w/${slug}/analytics/imports/new`}>
                Import CSV
              </LinkButton>
            ) : null}
            {ctx.permissions.has("reports.generate") ? <LinkButton href={`/w/${slug}/analytics/report?${toQuery(f)}`}>Client report</LinkButton> : null}
          </>
        }
      />
      {data.accounts.length === 0 ? (
        <Card>
          <EmptyState
            title={f.clientId ? "This client has no marketing accounts" : "No marketing accounts yet"}
            description="Add a website or social account, then import its CSV exports or enter numbers by hand."
            action={canManage ? <LinkButton href={`/w/${slug}/analytics/accounts/new${f.clientId ? `?clientId=${f.clientId}` : ""}`}>Add account</LinkButton> : null}
          />
        </Card>
      ) : (
        <>
          <form className="mb-6 flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-4 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted">Range</span>
              <select name="days" defaultValue={String(f.days)} className="h-9 rounded-md border border-line px-2">
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted">Client</span>
              <select name="client" defaultValue={f.clientId ?? ""} className="h-9 rounded-md border border-line px-2">
                <option value="">All accounts</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {clientDisplayName(c)}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="flex flex-col gap-1">
              <legend className="text-xs text-muted">Accounts</legend>
              <div className="flex flex-wrap gap-3 pt-1">
                {data.accounts.map((a) => (
                  <label key={a.id} className="flex items-center gap-1.5">
                    <input type="checkbox" name="account" value={a.id} defaultChecked={f.accountIds.length === 0 || f.accountIds.includes(a.id)} /> {a.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted">Top content by</span>
              <select name="content" defaultValue={f.contentMetric} className="h-9 rounded-md border border-line px-2">
                <option value="views">Views</option>
                <option value="conversions">Conversions</option>
              </select>
            </label>
            <input type="hidden" name="geo" value={f.geoLevel} />
            <button type="submit" className="h-9 rounded-md bg-accent px-4 text-white">
              Apply
            </button>
          </form>
          <p className="mb-4 text-xs text-muted">
            Latest data:{" "}
            {data.selected.map((id, i) => {
              const latest = data.freshness.find((x) => x.accountId === id)?.latest;
              return (
                <span key={id}>
                  {i > 0 ? " · " : ""}
                  <Link href={`/w/${slug}/analytics/accounts/${id}`} className="hover:underline">
                    {names.get(id)}
                  </Link>{" "}
                  {latest ? formatDate(latest) : "none"}
                </span>
              );
            })}
          </p>
          <OverviewBody data={data} geoLinks={(level) => `/w/${slug}/analytics?${toQuery({ ...f, geoLevel: level as typeof f.geoLevel })}`} />
        </>
      )}
    </>
  );
}
