// Printable client report (REPORT-001 MVP): the browser's "Save as PDF" produces
// the file. Server-side PDF rendering is not implemented (Architecture §0).
import { requireWorkspace } from "@/platform/auth/session";
import { authorize } from "@/modules/workspace/context";
import { getOverview } from "@/modules/analytics/service";
import { clientDisplayName, getClient } from "@/modules/crm/service";
import { formatDate } from "@/components/display";
import { OverviewBody } from "../overview";
import { PrintButton } from "../charts";
import { parseFilters, type AnalyticsSearch } from "../filters";

export const dynamic = "force-dynamic";

export default async function ReportPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<AnalyticsSearch> }) {
  const { slug } = await params;
  const f = parseFilters(await searchParams);
  const ctx = await requireWorkspace(slug);
  authorize(ctx, "reports.generate");
  const [data, client] = await Promise.all([getOverview(ctx, f), f.clientId ? getClient(ctx, f.clientId) : Promise.resolve(null)]);
  const accounts = data.accounts.filter((a) => data.selected.includes(a.id));
  return (
    <article className="mx-auto max-w-4xl bg-surface p-8 print:p-0">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="text-sm text-muted">{ctx.name}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{client ? clientDisplayName(client) : "Marketing"} performance report</h1>
          <p className="mt-1 text-sm text-muted">
            {formatDate(data.range.start)} – {formatDate(data.range.end)} · compared with {formatDate(data.previous.start)} – {formatDate(data.previous.end)}
          </p>
          <p className="mt-1 text-xs text-faint">Accounts: {accounts.map((a) => a.name).join(", ") || "none"}</p>
        </div>
        <PrintButton />
      </header>
      <OverviewBody data={data} />
      <footer className="mt-8 border-t border-line pt-4 text-xs text-faint">
        Figures come from imported platform reports and manual entries. Days without data are shown as gaps. Generated {formatDate(new Date())}.
      </footer>
    </article>
  );
}
