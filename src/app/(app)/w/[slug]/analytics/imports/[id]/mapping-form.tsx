"use client";
import type { ActionResult } from "@/platform/errors";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";

type Column = { role: string; metricKey?: string };

const ROLES = [
  ["ignore", "Ignore"],
  ["date", "Date / period"],
  ["period_start", "Period start"],
  ["period_end", "Period end"],
  ["content_id", "Content ID"],
  ["content_url", "Content URL / page path"],
  ["content_title", "Content title"],
  ["content_type", "Content type"],
  ["published_at", "Published date"],
  ["traffic_source", "Traffic source / medium"],
  ["country", "Country"],
  ["region", "Region"],
  ["city", "City"],
] as const;

export function MappingForm({
  action,
  headers,
  sample,
  mapping,
  metrics,
  currencies,
  disabled,
}: {
  action: (state: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;
  headers: string[];
  sample: string[][];
  mapping: {
    adapterId: string;
    columns: Record<string, Column>;
    dateFormat: string;
    periodStart?: string;
    periodEnd?: string;
    currency?: string;
    inFileDuplicates: string;
    defaultContentType: string;
  };
  metrics: { value: string; label: string }[];
  currencies: { value: string; label: string }[];
  disabled?: boolean;
}) {
  const options = [...ROLES.map(([value, label]) => ({ value, label })), ...metrics.map((m) => ({ value: `metric:${m.value}`, label: `Metric: ${m.label}` }))];
  const valueOf = (h: string) => {
    const c = mapping.columns[h];
    if (!c) return "ignore";
    return c.role === "metric" && c.metricKey ? `metric:${c.metricKey}` : c.role;
  };
  return (
    <ActionForm action={action} className="space-y-6">
      <fieldset disabled={disabled} className="space-y-6">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2 pr-3 font-medium">Column in file</th>
                <th className="py-2 pr-3 font-medium">Sample values</th>
                <th className="py-2 font-medium">Use as</th>
              </tr>
            </thead>
            <tbody>
              {headers.map((h, i) => (
                <tr key={`${h}-${i}`} className="border-t border-line">
                  <td className="py-2 pr-3 font-medium">{h || <span className="text-faint">(empty header)</span>}</td>
                  <td className="max-w-64 truncate py-2 pr-3 text-xs text-muted">
                    {sample
                      .map((r) => r[i] ?? "")
                      .filter(Boolean)
                      .slice(0, 3)
                      .join(" · ") || "—"}
                  </td>
                  <td className="py-2">
                    <select name={`col_${i}`} defaultValue={valueOf(h)} aria-label={`Use column ${h} as`} className="h-9 w-full min-w-48 rounded-md border border-line bg-surface px-2 text-sm">
                      {options.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField
            name="adapterId"
            label="File shape"
            defaultValue={mapping.adapterId}
            options={[
              { value: "timeseries", label: "Totals over time (one row per day/month)" },
              { value: "content_performance", label: "Per page / post" },
              { value: "breakdown", label: "Breakdown (sources or locations)" },
            ]}
          />
          <SelectField
            name="dateFormat"
            label="Date format"
            defaultValue={mapping.dateFormat}
            options={[
              { value: "auto", label: "Detect automatically" },
              { value: "YMD", label: "Year-month-day" },
              { value: "DMY", label: "Day/month/year" },
              { value: "MDY", label: "Month/day/year" },
            ]}
          />
          <SelectField
            name="inFileDuplicates"
            label="Rows that repeat with different values"
            defaultValue={mapping.inFileDuplicates}
            options={[
              { value: "block", label: "Stop and show me" },
              { value: "keep_first", label: "Keep the first" },
              { value: "keep_last", label: "Keep the last" },
              { value: "exclude", label: "Leave them out" },
            ]}
          />
          <TextField name="periodStart" label="Period start (no date column)" type="date" defaultValue={mapping.periodStart ?? ""} hint="For exports covering one period, e.g. 'last 28 days'." />
          <TextField name="periodEnd" label="Period end" type="date" defaultValue={mapping.periodEnd ?? ""} />
          <SelectField name="currency" label="Revenue currency" defaultValue={mapping.currency ?? ""} options={[{ value: "", label: "— Account default —" }, ...currencies]} />
          <SelectField
            name="defaultContentType"
            label="Content type when not in file"
            defaultValue={mapping.defaultContentType}
            options={["PAGE", "POST", "REEL", "STORY", "VIDEO", "SHORT", "CAROUSEL", "EMAIL", "PRODUCT", "OTHER"].map((t) => ({ value: t, label: t.charAt(0) + t.slice(1).toLowerCase() }))}
          />
          <TextField name="templateName" label="Save mapping as template (optional)" placeholder="e.g. GA4 pages export" hint="Files with the same columns reuse it." />
        </div>
      </fieldset>
      {disabled ? null : <SubmitButton pendingText="Checking rows…">Check rows</SubmitButton>}
    </ActionForm>
  );
}
