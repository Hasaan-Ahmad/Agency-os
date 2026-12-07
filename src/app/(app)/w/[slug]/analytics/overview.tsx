// Analytics overview body, shared by the page and the printable report.
import type { getOverview } from "@/modules/analytics/service";
import { TRAFFIC_SOURCE_LABEL } from "@/modules/analytics/domain/catalog";
import { countryName } from "@/modules/ingestion/domain/parse";
import { formatDate, formatNumber } from "@/components/display";
import { Card, CardHeader, Notice } from "@/components/ui/primitives";
import { CHART_COLORS, SourcesDonut, TrafficChart } from "./charts";

type Overview = Awaited<ReturnType<typeof getOverview>>;

function Delta({ pct, partial }: { pct: string | null; partial: boolean }) {
  if (pct === null) return <span className="text-xs text-faint">No comparison</span>;
  const n = Number(pct);
  const tone = n > 0 ? "text-positive" : n < 0 ? "text-danger" : "text-muted";
  return (
    <span className={`text-xs ${tone}`}>
      {n > 0 ? "▲" : n < 0 ? "▼" : "•"} {Math.abs(n)}% vs previous {partial ? <span className="text-warning">(partial data)</span> : null}
    </span>
  );
}

export function OverviewBody({ data, geoLinks }: { data: Overview; geoLinks?: (level: string) => string }) {
  const metric = (key: string) => data.metrics.find((m) => m.key === key)!;
  const sourcesTotal = data.sources ? data.sources.rows.reduce((n, r) => n + Number(r.value), 0) + Number(data.sources.unattributed ?? 0) : 0;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.cards.map((c) => (
          <Card key={c.metricKey} className="p-5">
            <p className="text-sm text-muted">{c.label}</p>
            <p className="tabular mt-1 text-2xl font-semibold">{c.current.value === null ? "—" : formatNumber(c.current.value, c.unit)}</p>
            {c.current.value === null ? (
              <p className="mt-1 text-xs text-faint">{c.current.reason ?? "No data"}</p>
            ) : (
              <>
                <Delta pct={c.deltaPct} partial={c.partial} />
                {c.current.coverage < 1 ? <p className="text-xs text-warning">Data for {Math.round(c.current.coverage * 100)}% of days</p> : null}
              </>
            )}
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title={`Daily ${metric(data.series.metricKey).label.toLowerCase()}`} description={`${formatDate(data.range.start)} – ${formatDate(data.range.end)}. Days without data are gaps, not zero.`} />
        <div className="p-5">
          <TrafficChart label={metric(data.series.metricKey).label} points={data.series.points.map((p) => ({ date: p.date, value: p.value }))} />
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Traffic sources" description={data.sources ? `By ${metric(data.sources.metricKey).label.toLowerCase()}` : undefined} />
          {!data.sources || data.sources.rows.length === 0 ? (
            <p className="p-5 text-sm text-muted">No source breakdown in this range. Import a report with a source/medium column.</p>
          ) : (
            <div className="grid gap-4 p-5 sm:grid-cols-[12rem_1fr]">
              <SourcesDonut rows={data.sources.rows.map((r) => ({ label: TRAFFIC_SOURCE_LABEL[r.key] ?? r.key, value: Number(r.value) }))} />
              <ul className="space-y-1.5 text-sm">
                {data.sources.rows.map((r, i) => (
                  <li key={r.key} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                    <span className="flex-1">{TRAFFIC_SOURCE_LABEL[r.key] ?? r.key}</span>
                    <span className="tabular">{formatNumber(r.value, "COUNT")}</span>
                    <span className="tabular w-12 text-right text-muted">{sourcesTotal ? `${((Number(r.value) / sourcesTotal) * 100).toFixed(0)}%` : ""}</span>
                  </li>
                ))}
                {data.sources.unattributed ? (
                  <li className="flex items-center gap-2 text-muted">
                    <span className="h-2.5 w-2.5 rounded-full bg-line" />
                    <span className="flex-1">Not broken down</span>
                    <span className="tabular">{formatNumber(data.sources.unattributed, "COUNT")}</span>
                    <span className="w-12" />
                  </li>
                ) : null}
              </ul>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Audience location"
            description={`By ${metric(data.location.metricKey).label.toLowerCase()}`}
            actions={
              geoLinks && data.location.available.length > 1 ? (
                <span className="flex gap-1 text-xs print:hidden">
                  {data.location.available.map((l) => (
                    <a key={l} href={geoLinks(l)} className={`rounded-full border px-2 py-0.5 ${l === data.location.level ? "border-accent text-accent" : "border-line text-muted"}`}>
                      {l}
                    </a>
                  ))}
                </span>
              ) : null
            }
          />
          {data.location.rows.length === 0 ? (
            <p className="p-5 text-sm text-muted">
              {data.location.available.length ? `No ${data.location.level}-level data. Choose another level.` : "No location data in this range."}
            </p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {data.location.rows.slice(0, 10).map((r) => (
                <li key={`${r.country}|${r.region}|${r.city}`} className="flex px-5 py-2">
                  <span className="flex-1">{[r.city, r.region, countryName(r.country)].filter(Boolean).join(", ")}</span>
                  <span className="tabular">{formatNumber(r.value, "COUNT")}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Top content" description={`By ${metric(data.topContent.metricKey).label.toLowerCase()}`} />
        {data.topContent.excludedOverlapping > 0 ? (
          <div className="px-5 pt-4">
            <Notice tone="warning">{data.topContent.excludedOverlapping} value(s) cover dates outside this range and were left out.</Notice>
          </div>
        ) : null}
        {data.topContent.rows.length === 0 ? (
          <p className="p-5 text-sm text-muted">No content-level data yet. Import a pages or posts export.</p>
        ) : (
          <ol className="divide-y divide-line text-sm">
            {data.topContent.rows.map((r, i) => (
              <li key={r.contentItemId} className="flex items-center gap-3 px-5 py-2">
                <span className="tabular w-5 text-faint">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">
                  {r.item?.url ? (
                    <a href={r.item.url} className="hover:underline" rel="noreferrer noopener" target="_blank">
                      {r.item.title ?? r.item.externalKey}
                    </a>
                  ) : (
                    (r.item?.title ?? r.item?.externalKey)
                  )}
                  <span className="ml-2 text-xs text-faint">{r.item?.contentType.toLowerCase()}</span>
                </span>
                <span className="tabular">{r.value === null ? <span className="text-faint">no data</span> : formatNumber(r.value, "COUNT")}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
