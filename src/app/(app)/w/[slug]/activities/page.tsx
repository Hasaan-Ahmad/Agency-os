import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { listRecentActivities } from "@/modules/activities/service";
import { formatDateTime, personName } from "@/components/display";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function ActivitiesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireWorkspace(slug);
  const activities = await listRecentActivities(ctx, 100);
  return (
    <>
      <PageHeader title="Activities" description="The latest 100 activities across the workspace. Log new ones from a lead, deal, company or contact." />
      <Card>
        {activities.length === 0 ? (
          <EmptyState title="No activity yet" />
        ) : (
          <ol className="divide-y divide-line">
            {activities.map((a) => (
              <li key={a.id} className="px-5 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={a.source === "SYSTEM" ? "neutral" : "accent"}>{a.type.label}</Badge>
                  <span className="font-medium">{a.subject}</span>
                  <span className="ml-auto text-xs text-faint">{formatDateTime(a.occurredAt, ctx.settings.timezone)}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                  {a.associations.map((as) =>
                    as.deal ? (
                      <Link key={as.id} href={`/w/${slug}/deals/${as.deal.id}`} className="hover:underline">
                        Deal: {as.deal.title}
                      </Link>
                    ) : as.company ? (
                      <Link key={as.id} href={`/w/${slug}/companies/${as.company.id}`} className="hover:underline">
                        Company: {as.company.name}
                      </Link>
                    ) : as.contact ? (
                      <Link key={as.id} href={`/w/${slug}/contacts/${as.contact.id}`} className="hover:underline">
                        Contact: {personName(as.contact)}
                      </Link>
                    ) : as.lead ? (
                      <Link key={as.id} href={`/w/${slug}/leads/${as.lead.id}`} className="hover:underline">
                        Lead: {as.lead.fullName}
                      </Link>
                    ) : null,
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  );
}
