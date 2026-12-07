import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { getImport } from "@/modules/ingestion/service";
import { METRICS, METRIC_BY_KEY } from "@/modules/analytics/domain/catalog";
import { CURRENCIES } from "@/shared/currencies";
import { ActionButton } from "@/components/action-button";
import { ActionForm, SubmitButton } from "@/components/form";
import { formatDate, formatDateTime } from "@/components/display";
import { Badge, Card, CardHeader, Notice, PageHeader, Stat, Table, Td, Th } from "@/components/ui/primitives";
import { cancelImportAction, commitImportAction, revertImportAction, saveMappingAction } from "../../../_actions/analytics";
import { MappingForm } from "./mapping-form";

export const dynamic = "force-dynamic";

type Preview = {
  duplicateOfBatchId?: string | null;
  perMetric?: Record<string, number>;
  firstDate?: string | null;
  lastDate?: string | null;
  conflicts?: { metricKey: string; period: string; existing: string; incoming: string; origin: string }[];
  contentItems?: number;
  dateFormat?: string;
  blockedByDuplicates?: boolean;
  templateName?: string | null;
};

export default async function ImportPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await requireWorkspace(slug);
  const { batch, problemRows, structure, mapping } = await getImport(ctx, id);
  const preview = (batch.preview ?? {}) as Preview;
  const canRun = ctx.permissions.has("imports.run");
  const editable = canRun && (batch.status === "NEEDS_MAPPING" || batch.status === "IN_REVIEW");
  const account = batch.dataset?.marketingAccount;

  return (
    <>
      <PageHeader
        title={batch.fileName}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone={batch.status === "COMPLETED" ? "positive" : batch.status === "IN_REVIEW" ? "info" : batch.status === "NEEDS_MAPPING" ? "warning" : "neutral"}>
              {batch.status.replace("_", " ").toLowerCase()}
            </Badge>
            {account ? (
              <Link href={`/w/${slug}/analytics/accounts/${account.id}`} className="underline">
                {account.name}
              </Link>
            ) : null}
            · {batch.dataset?.name} · uploaded {formatDateTime(batch.createdAt, ctx.settings.timezone)} · {structure.rowCount} rows, {structure.encoding}, “{structure.delimiter === "\t" ? "tab" : structure.delimiter}” separated
          </span>
        }
      />
      {preview.duplicateOfBatchId ? (
        <div className="mb-4">
          <Notice tone="warning">
            This exact file was already imported into this dataset (
            <Link href={`/w/${slug}/analytics/imports/${preview.duplicateOfBatchId}`} className="underline">
              see earlier import
            </Link>
            ). Importing it again changes nothing unless values differ.
          </Notice>
        </div>
      ) : null}
      {preview.templateName ? (
        <div className="mb-4">
          <Notice tone="info">Mapping loaded from template “{preview.templateName}”.</Notice>
        </div>
      ) : null}
      {batch.error ? (
        <div className="mb-4">
          <Notice tone="danger">{batch.error}</Notice>
        </div>
      ) : null}

      {batch.status === "NEEDS_MAPPING" || batch.status === "IN_REVIEW" ? (
        <Card className="mb-6">
          <CardHeader title="Step 2: match columns" description="We guessed from the column names. Check each one; unmatched columns are ignored." />
          <div className="p-5">
            <MappingForm
              action={saveMappingAction.bind(null, slug, batch.id, structure.headers)}
              headers={structure.headers}
              sample={structure.sample}
              mapping={mapping}
              metrics={METRICS.map((m) => ({ value: m.key, label: m.label }))}
              currencies={CURRENCIES.map((c) => ({ value: c.code, label: c.code }))}
              disabled={!editable}
            />
          </div>
        </Card>
      ) : null}

      {batch.status !== "NEEDS_MAPPING" && batch.status !== "CANCELLED" ? (
        <Card className="mb-6">
          <CardHeader title={batch.status === "IN_REVIEW" ? "Step 3: review" : "Summary"} />
          <div className="grid gap-4 p-5 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Rows accepted" value={batch.rowsAccepted} />
            <Stat label="Rows rejected" value={batch.rowsRejected} tone={batch.rowsRejected ? "danger" : undefined} />
            <Stat label="Rows skipped" value={batch.rowsSkipped} hint="Blank or total rows" />
            <Stat label="New values" value={batch.obsNew} />
            <Stat label="Unchanged" value={batch.obsUnchanged} />
            <Stat label="Conflicting" value={batch.obsConflicting} hint="Differ from current values" />
          </div>
          <div className="border-t border-line px-5 py-4 text-sm text-muted">
            {preview.firstDate ? (
              <p>
                Dates {formatDate(preview.firstDate)} – {formatDate(preview.lastDate ?? preview.firstDate)}
                {preview.dateFormat ? ` (read as ${preview.dateFormat})` : ""}.
              </p>
            ) : null}
            {preview.perMetric ? (
              <p>
                {Object.entries(preview.perMetric)
                  .map(([k, n]) => `${METRIC_BY_KEY.get(k)?.label ?? k}: ${n}`)
                  .join(" · ")}
                {preview.contentItems ? ` · ${preview.contentItems} pages/posts` : ""}
              </p>
            ) : null}
            {batch.status === "COMPLETED" || batch.status === "REVERTED" ? (
              <p className="mt-1">
                Saved {batch.obsCommitted} values, replaced {batch.obsSuperseded}
                {batch.committedAt ? ` on ${formatDateTime(batch.committedAt, ctx.settings.timezone)}` : ""}.
                {batch.revertedAt ? ` Reverted ${formatDateTime(batch.revertedAt, ctx.settings.timezone)}.` : ""}
              </p>
            ) : null}
          </div>
          {preview.blockedByDuplicates ? (
            <div className="px-5 pb-4">
              <Notice tone="warning">
                {batch.obsInFileDuplicate} value(s) appear more than once in the file with different numbers. Choose how to handle repeated rows above and check again.
              </Notice>
            </div>
          ) : null}
          {preview.conflicts && preview.conflicts.length > 0 && batch.status === "IN_REVIEW" ? (
            <div className="border-t border-line px-5 py-4">
              <p className="mb-2 text-sm font-medium">Examples of conflicting values</p>
              <ul className="space-y-1 text-xs text-muted">
                {preview.conflicts.map((c, i) => (
                  <li key={i}>
                    {METRIC_BY_KEY.get(c.metricKey)?.label ?? c.metricKey}, {c.period}: current {c.existing} ({c.origin.toLowerCase()}) → file {c.incoming}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {batch.status === "IN_REVIEW" && canRun ? (
            <ActionForm action={commitImportAction.bind(null, slug, batch.id, batch.version)} className="space-y-3 border-t border-line p-5">
              {batch.obsConflicting > 0 ? (
                <fieldset className="space-y-1.5 text-sm">
                  <legend className="mb-1 font-medium">When a value already exists with a different number</legend>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="conflictPolicy" value="SUPERSEDE" defaultChecked /> Use the file (the old value is kept in history; revert restores it)
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="conflictPolicy" value="KEEP_EXISTING" /> Keep current values
                  </label>
                </fieldset>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <SubmitButton pendingText="Importing…" disabled={preview.blockedByDuplicates || batch.rowsAccepted === 0}>
                  Import {batch.obsNew + batch.obsConflicting} values
                </SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </Card>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {editable ? (
          <ActionButton variant="secondary" action={cancelImportAction.bind(null, slug, batch.id)} confirmText="Click again to cancel">
            Cancel import
          </ActionButton>
        ) : null}
        {batch.status === "COMPLETED" && ctx.permissions.has("imports.revert") ? (
          <ActionButton variant="danger" action={revertImportAction.bind(null, slug, batch.id)} confirmText="Click again to revert">
            Revert import
          </ActionButton>
        ) : null}
      </div>

      {problemRows.length > 0 ? (
        <Card className="mt-6">
          <CardHeader title="Rows not imported" description="First 100 rejected or skipped rows, with the reason." />
          <Table>
            <thead>
              <tr>
                <Th>Row</Th>
                <Th>Status</Th>
                <Th>Reason</Th>
                <Th>Data</Th>
              </tr>
            </thead>
            <tbody>
              {problemRows.map((r) => (
                <tr key={r.id}>
                  <Td className="tabular">{r.rowNumber}</Td>
                  <Td>
                    <Badge tone={r.status === "REJECTED" ? "danger" : "neutral"}>{r.status.toLowerCase()}</Badge>
                  </Td>
                  <Td className="text-sm">
                    {r.reason ?? ""}
                    {Array.isArray(r.errors)
                      ? (r.errors as { message: string }[]).map((e, i) => (
                          <div key={i} className="text-xs text-muted">
                            {e.message}
                          </div>
                        ))
                      : null}
                  </Td>
                  <Td className="max-w-80 truncate text-xs text-muted">{Object.values((r.raw ?? {}) as Record<string, string>).join(" | ")}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}
