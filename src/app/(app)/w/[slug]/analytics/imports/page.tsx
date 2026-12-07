import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { listImports } from "@/modules/ingestion/service";
import { formatDateTime } from "@/components/display";
import { Badge, Card, EmptyState, LinkButton, PageHeader, Table, Td, Th } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";
const STATUS_TONE = { NEEDS_MAPPING: "warning", IN_REVIEW: "info", COMPLETED: "positive", FAILED: "danger", CANCELLED: "neutral", REVERTED: "neutral" } as const;

export default async function ImportsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireWorkspace(slug);
  const imports = await listImports(ctx);
  return (
    <>
      <PageHeader
        title="Imports"
        description="CSV exports from analytics and social platforms. Every import can be reviewed before it lands and reverted afterwards."
        actions={ctx.permissions.has("imports.run") ? <LinkButton href={`/w/${slug}/analytics/imports/new`}>Import CSV</LinkButton> : null}
      />
      <Card>
        {imports.length === 0 ? (
          <EmptyState title="No imports yet" description="Export a report as CSV from Google Analytics, Search Console, Instagram, YouTube or similar, then upload it here." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>File</Th>
                <Th>Account</Th>
                <Th>Status</Th>
                <Th className="text-right">Values</Th>
                <Th>Uploaded</Th>
              </tr>
            </thead>
            <tbody>
              {imports.map((b) => (
                <tr key={b.id} className="hover:bg-canvas">
                  <Td>
                    <Link href={`/w/${slug}/analytics/imports/${b.id}`} className="font-medium hover:underline">
                      {b.fileName}
                    </Link>
                  </Td>
                  <Td className="text-muted">
                    {b.dataset ? `${b.dataset.marketingAccount.name} · ${b.dataset.name}` : "—"}
                  </Td>
                  <Td>
                    <Badge tone={STATUS_TONE[b.status]}>{b.status.replace("_", " ").toLowerCase()}</Badge>
                  </Td>
                  <Td className="tabular text-right">{b.status === "COMPLETED" || b.status === "REVERTED" ? b.obsCommitted : "—"}</Td>
                  <Td className="text-muted">{formatDateTime(b.createdAt, ctx.settings.timezone)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
