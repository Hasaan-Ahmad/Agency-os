import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { getDeal } from "@/modules/deals/service";
import { userNames } from "@/modules/members/service";
import { DealForm } from "@/components/record-forms";
import { ActionButton } from "@/components/action-button";
import { DealStatusBadge, Money, formatDate, formatDateTime } from "@/components/display";
import { Timeline, TaskPanel } from "@/components/timeline";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { Card, CardHeader, Notice, PageHeader } from "@/components/ui/primitives";
import { archiveDealAction, changeStageAction, deleteDealAction, updateDealAction } from "../../_actions/crm";
import { pickerOptions } from "../../_lib/options";

export const dynamic = "force-dynamic";

export default async function DealPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await requireWorkspace(slug);
  const [deal, options] = await Promise.all([getDeal(ctx, id), pickerOptions(ctx)]);
  const names = await userNames(deal.history.map((h) => h.changedById).filter((x): x is string => !!x));
  const stageName = new Map(deal.stages.map((s) => [s.id, s.name]));
  const canWrite = ctx.permissions.has("crm.write");
  return (
    <>
      <PageHeader
        title={deal.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <DealStatusBadge status={deal.status} />
            {deal.pipeline.name} · {deal.stage.name}
            {deal.valueAmount ? (
              <>
                {" "}
                · <Money amount={deal.valueAmount.toString()} currency={deal.currency} />
              </>
            ) : null}
            {deal.lead ? (
              <>
                {" "}
                · from lead{" "}
                <Link className="underline" href={`/w/${slug}/leads/${deal.lead.id}`}>
                  {deal.lead.fullName}
                </Link>
              </>
            ) : null}
          </span>
        }
      />
      {deal.archivedAt ? (
        <div className="mb-4">
          <Notice tone="warning">This deal is archived and hidden from the board and dashboard totals.</Notice>
        </div>
      ) : null}
      {deal.status === "LOST" ? (
        <div className="mb-4">
          <Notice tone="info">
            Lost on {formatDate(deal.lostAt)}: {deal.lostReason}
          </Notice>
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <DealForm
                action={updateDealAction.bind(null, slug, deal.id, deal.version)}
                {...options}
                values={{
                  ...deal,
                  valueAmount: deal.valueAmount?.toString() ?? null,
                  expectedCloseDate: deal.expectedCloseDate?.toISOString().slice(0, 10) ?? null,
                }}
                submitLabel="Save deal"
                disabled={!canWrite || !!deal.archivedAt}
              />
            </div>
          </Card>
          <TaskPanel ctx={ctx} entity={{ kind: "deal", id: deal.id }} />
          <Timeline ctx={ctx} entity={{ kind: "deal", id: deal.id }} />
        </div>
        <div className="space-y-6">
          {ctx.permissions.has("deals.move") && !deal.archivedAt ? (
            <Card>
              <CardHeader title="Stage" description="Keyboard-friendly alternative to dragging on the board." />
              <ActionForm action={changeStageAction.bind(null, slug, deal.id, deal.version)} className="space-y-3 p-5">
                <SelectField name="stageId" label="Move to" defaultValue={deal.stageId} options={deal.stages.map((s) => ({ value: s.id, label: s.name }))} />
                <TextField name="lostReason" label="Lost reason" hint="Required when moving to Lost." />
                <SubmitButton size="sm">Update stage</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Stage history" />
            <ol className="divide-y divide-line text-sm">
              {deal.history.map((h) => (
                <li key={h.id} className="px-5 py-2.5">
                  <p>
                    {h.fromStageId ? `${stageName.get(h.fromStageId) ?? "Deleted stage"} → ` : "Created in "}
                    <span className="font-medium">{stageName.get(h.toStageId) ?? "Deleted stage"}</span>
                  </p>
                  <p className="text-xs text-faint">
                    {formatDateTime(h.changedAt, ctx.settings.timezone)} · {(h.changedById ? names.get(h.changedById) : undefined) ?? "Unknown"} · {h.source.toLowerCase()}
                  </p>
                </li>
              ))}
            </ol>
          </Card>
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Manage</h2>
            <div className="flex flex-wrap gap-2">
              {ctx.permissions.has("crm.archive") ? (
                <ActionButton variant="secondary" size="sm" action={archiveDealAction.bind(null, slug, deal.id, !deal.archivedAt)}>
                  {deal.archivedAt ? "Unarchive" : "Archive"}
                </ActionButton>
              ) : null}
              {ctx.permissions.has("crm.delete") ? (
                <ActionButton variant="danger" size="sm" action={deleteDealAction.bind(null, slug, deal.id)} confirmText="Click again to delete">
                  Delete
                </ActionButton>
              ) : null}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
