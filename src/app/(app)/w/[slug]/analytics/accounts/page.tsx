import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { listAccounts } from "@/modules/analytics/service";
import { clientDisplayName } from "@/modules/crm/service";
import { Badge, Card, EmptyState, LinkButton, PageHeader, Table, Td, Th } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function AccountsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ archived?: string }> }) {
  const { slug } = await params;
  const { archived } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const accounts = await listAccounts(ctx, { includeArchived: archived === "1" });
  const canManage = ctx.permissions.has("analytics.accounts.manage");
  return (
    <>
      <PageHeader
        title="Marketing accounts"
        description="Websites and social profiles whose numbers you track."
        actions={canManage ? <LinkButton href={`/w/${slug}/analytics/accounts/new`}>Add account</LinkButton> : null}
      />
      <p className="mb-3 text-sm">
        <Link className="text-accent hover:underline" href={`/w/${slug}/analytics/accounts${archived === "1" ? "" : "?archived=1"}`}>
          {archived === "1" ? "Hide archived" : "Show archived"}
        </Link>
      </p>
      <Card>
        {accounts.length === 0 ? (
          <EmptyState title="No accounts yet" action={canManage ? <LinkButton href={`/w/${slug}/analytics/accounts/new`}>Add account</LinkButton> : null} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Account</Th>
                <Th>Platform</Th>
                <Th>Client</Th>
                <Th>Datasets</Th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} className="hover:bg-canvas">
                  <Td>
                    <Link href={`/w/${slug}/analytics/accounts/${a.id}`} className="font-medium hover:underline">
                      {a.name}
                    </Link>
                    {a.archivedAt ? <Badge className="ml-2">Archived</Badge> : null}
                    {a.handleOrUrl ? <div className="text-xs text-muted">{a.handleOrUrl}</div> : null}
                  </Td>
                  <Td className="text-muted">{a.platform.charAt(0) + a.platform.slice(1).toLowerCase()}</Td>
                  <Td className="text-muted">{a.client ? clientDisplayName(a.client) : "Agency"}</Td>
                  <Td className="text-muted">{a.datasets.map((d) => d.name).join(", ")}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
