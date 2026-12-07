import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { getAccount, listObservations } from "@/modules/analytics/service";
import { METRICS } from "@/modules/analytics/domain/catalog";
import { todayInTimeZone, addDays } from "@/shared/dates";
import { ActionButton } from "@/components/action-button";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { formatDate, formatNumber } from "@/components/display";
import { Badge, Card, CardHeader, LinkButton, PageHeader, Table, Td, Th } from "@/components/ui/primitives";
import { archiveAccountAction, createDatasetAction, recordManualAction, updateAccountAction } from "../../../_actions/analytics";
import { pickerOptions } from "../../../_lib/options";
import { AccountForm } from "../account-form";

export const dynamic = "force-dynamic";
const ORIGIN_TONE = { IMPORT: "info", MANUAL: "accent", CONNECTOR: "neutral" } as const;

export default async function AccountPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await requireWorkspace(slug);
  const [account, observations, options] = await Promise.all([getAccount(ctx, id), listObservations(ctx, id, 100), pickerOptions(ctx)]);
  const canManage = ctx.permissions.has("analytics.accounts.manage");
  const manual = account.datasets.find((d) => d.adapterId === "manual") ?? account.datasets[0];
  const yesterday = addDays(todayInTimeZone(ctx.settings.timezone), -1);
  const unit = new Map(METRICS.map((m) => [m.key, m.unit]));
  const label = new Map(METRICS.map((m) => [m.key, m.label]));
  return (
    <>
      <PageHeader
        title={account.name}
        description={`${account.platform.charAt(0) + account.platform.slice(1).toLowerCase()}${account.handleOrUrl ? ` · ${account.handleOrUrl}` : ""}`}
        actions={
          <>
            <LinkButton variant="secondary" href={`/w/${slug}/analytics?account=${account.id}`}>
              View analytics
            </LinkButton>
            {ctx.permissions.has("imports.run") ? <LinkButton href={`/w/${slug}/analytics/imports/new?account=${account.id}`}>Import CSV</LinkButton> : null}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {ctx.permissions.has("analytics.manual_entry") && manual ? (
            <Card>
              <CardHeader title="Enter a value" description="For numbers read off a dashboard. A new value replaces the previous one for the same metric and dates; both are kept in history." />
              <ActionForm action={recordManualAction.bind(null, slug, account.id)} className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
                <input type="hidden" name="datasetId" value={manual.id} />
                <SelectField name="metricKey" label="Metric" options={METRICS.map((m) => ({ value: m.key, label: m.label }))} className="lg:col-span-2" />
                <TextField name="periodStart" label="From" type="date" defaultValue={yesterday} />
                <TextField name="periodEnd" label="To" type="date" defaultValue={yesterday} />
                <TextField name="value" label="Value" inputMode="decimal" placeholder="e.g. 1,250 or 2:30" />
                <div className="lg:col-span-5">
                  <SubmitButton>Save value</SubmitButton>
                </div>
              </ActionForm>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Recent values" description="Current values only; replaced values stay in history." />
            {observations.length === 0 ? (
              <p className="p-5 text-sm text-muted">No data yet.</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Period</Th>
                    <Th>Metric</Th>
                    <Th>Breakdown</Th>
                    <Th className="text-right">Value</Th>
                    <Th>Origin</Th>
                  </tr>
                </thead>
                <tbody>
                  {observations.map((o) => (
                    <tr key={o.id}>
                      <Td className="whitespace-nowrap text-muted">
                        {formatDate(o.periodStart)}
                        {o.periodEnd.getTime() !== o.periodStart.getTime() ? ` – ${formatDate(o.periodEnd)}` : ""}
                      </Td>
                      <Td>{label.get(o.metricKey) ?? o.metricKey}</Td>
                      <Td className="max-w-56 truncate text-xs text-muted">
                        {[o.contentItem?.title ?? o.contentItem?.externalKey, o.sourceLabel ?? o.trafficSourceKey, o.geoCity ?? o.geoRegion ?? o.geoCountry].filter(Boolean).join(" · ") || "Total"}
                      </Td>
                      <Td className="tabular text-right">{formatNumber(o.value.toString(), unit.get(o.metricKey) ?? "COUNT", o.currency)}</Td>
                      <Td>
                        <Badge tone={ORIGIN_TONE[o.origin]}>{o.origin.toLowerCase()}</Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Account" />
            <div className="p-5">
              <AccountForm
                action={updateAccountAction.bind(null, slug, account.id)}
                values={account}
                clients={options.clients}
                currencies={options.currencies}
                submitLabel="Save"
                disabled={!canManage}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Datasets" description="Separate sources of data for this account. Imports pick one." />
            <ul className="divide-y divide-line text-sm">
              {account.datasets.map((d) => (
                <li key={d.id} className="px-5 py-2.5">
                  {d.name} <span className="text-xs text-faint">({d.adapterId})</span>
                </li>
              ))}
            </ul>
            {canManage ? (
              <ActionForm action={createDatasetAction.bind(null, slug, account.id)} className="flex items-end gap-2 border-t border-line p-5">
                <TextField name="name" label="New dataset" placeholder="e.g. GA4 pages" className="flex-1" />
                <SubmitButton size="sm">Add</SubmitButton>
              </ActionForm>
            ) : null}
          </Card>
          {canManage ? (
            <Card className="p-5">
              <ActionButton variant="secondary" size="sm" action={archiveAccountAction.bind(null, slug, account.id, !account.archivedAt)}>
                {account.archivedAt ? "Restore account" : "Archive account"}
              </ActionButton>
            </Card>
          ) : null}
          {account.client ? (
            <p className="text-sm text-muted">
              Client:{" "}
              <Link href={`/w/${slug}/clients/${account.client.id}`} className="underline">
                {account.client.company?.name ?? account.client.contact?.firstName}
              </Link>
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}
