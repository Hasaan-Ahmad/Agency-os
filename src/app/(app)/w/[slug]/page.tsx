import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { getCrmMetrics } from "@/modules/deals/service";
import { listTasks } from "@/modules/tasks/service";
import { listRecentActivities } from "@/modules/activities/service";
import { zonedDateTimeToInstant } from "@/modules/tasks/domain/due";
import { addDays, monthStart, todayInTimeZone } from "@/shared/dates";
import { MoneyList, formatDate, formatDateTime } from "@/components/display";
import { Badge, Card, CardHeader, EmptyState, LinkButton, PageHeader, Stat } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

const RANGES = [
  ["7", "Last 7 days"],
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
  ["month", "This month"],
] as const;

export default async function DashboardPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ range?: string }> }) {
  const { slug } = await params;
  const { range = "30" } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const tz = ctx.settings.timezone;
  const today = todayInTimeZone(tz);
  const key = RANGES.some(([k]) => k === range) ? range : "30";
  const fromDate = key === "month" ? monthStart(today) : addDays(today, -(Number(key) - 1));
  // Ranges are calendar days in the workspace time zone, today included (§13.3).
  const from = zonedDateTimeToInstant(fromDate, "00:00", tz);
  const toExclusive = zonedDateTimeToInstant(addDays(today, 1), "00:00", tz);
  const [metrics, { tasks }, activities] = await Promise.all([
    getCrmMetrics(ctx, { from, toExclusive }),
    listTasks(ctx, { scope: "mine" }),
    listRecentActivities(ctx, 8),
  ]);
  const due = tasks.filter((t) => t.bucket === "overdue" || t.bucket === "today");
  const canWrite = ctx.permissions.has("crm.write");

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${formatDate(fromDate)} – ${formatDate(today)} (${tz})`}
        actions={
          canWrite ? (
            <>
              <LinkButton href={`/w/${slug}/leads/new`}>New lead</LinkButton>
              <LinkButton variant="secondary" href={`/w/${slug}/deals/new`}>
                New deal
              </LinkButton>
            </>
          ) : null
        }
      />
      <nav aria-label="Date range" className="mb-6 flex flex-wrap gap-1.5">
        {RANGES.map(([k, label]) => (
          <Link
            key={k}
            href={`/w/${slug}?range=${k}`}
            aria-current={k === key ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-xs ${k === key ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:bg-surface"}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <Stat
            label="New leads"
            value={metrics.leads.total}
            hint={`${metrics.leads.open} open · ${metrics.leads.converted} converted · ${metrics.leads.disqualified} disqualified`}
          />
        </Card>
        <Card className="p-5">
          <Stat
            label="Open deals (now)"
            value={metrics.openDeals.count}
            hint={metrics.openDeals.withoutValue ? `${metrics.openDeals.withoutValue} without a value` : "All have a value"}
          />
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted">Pipeline value (now)</p>
          <div className="mt-1 text-xl font-semibold">
            <MoneyList items={metrics.pipelineValue} empty="No values yet" />
          </div>
          <p className="mt-1 text-xs text-faint">Open deals only, per currency</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted">Won in range</p>
          <div className="mt-1 text-xl font-semibold">
            {metrics.won.count} <span className="text-sm font-normal text-muted">deals</span>
          </div>
          <div className="text-sm">
            <MoneyList items={metrics.won.value} empty="" />
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Due for you"
            description="Overdue and due today"
            actions={
              <LinkButton size="sm" variant="secondary" href={`/w/${slug}/tasks`}>
                All tasks
              </LinkButton>
            }
          />
          {due.length === 0 ? (
            <EmptyState title="You're all caught up" />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {due.slice(0, 10).map((t) => (
                <li key={t.id} className="flex items-center gap-2 px-5 py-2.5">
                  <span className="flex-1">{t.title}</span>
                  <Badge tone={t.bucket === "overdue" ? "danger" : "warning"}>{t.bucket === "overdue" ? `Overdue · ${formatDate(t.dueDate)}` : "Today"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader
            title="Recent activity"
            actions={
              <LinkButton size="sm" variant="secondary" href={`/w/${slug}/activities`}>
                All
              </LinkButton>
            }
          />
          {activities.length === 0 ? (
            <EmptyState title="No activity yet" description="Log calls, emails and meetings on leads, deals and contacts." />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {activities.map((a) => (
                <li key={a.id} className="px-5 py-2.5">
                  <span className="font-medium">{a.subject}</span>
                  <span className="ml-2 text-xs text-faint">
                    {a.type.label} · {formatDateTime(a.occurredAt, tz)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
