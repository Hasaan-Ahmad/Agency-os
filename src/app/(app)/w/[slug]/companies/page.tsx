import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { listCompanies } from "@/modules/crm/service";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, Table, Td, Th } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function CompaniesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; archived?: string }> }) {
  const { slug } = await params;
  const { q, archived } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const companies = await listCompanies(ctx, { q, archived: archived === "1" });
  const canWrite = ctx.permissions.has("crm.write");
  return (
    <>
      <PageHeader
        title="Companies"
        description="Organizations you sell to or work with."
        actions={
          <>
            {ctx.permissions.has("exports.crm") ? (
              <LinkButton variant="secondary" href={`/w/${slug}/export/companies`} prefetch={false}>
                Export CSV
              </LinkButton>
            ) : null}
            {canWrite ? <LinkButton href={`/w/${slug}/companies/new`}>New company</LinkButton> : null}
          </>
        }
      />
      <form className="mb-4 flex flex-wrap items-center gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search name, domain or industry" className="max-w-xs" aria-label="Search companies" />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" name="archived" value="1" defaultChecked={archived === "1"} /> Archived
        </label>
        <button className="text-sm text-accent hover:underline" type="submit">
          Apply
        </button>
      </form>
      <Card>
        {companies.length === 0 ? (
          <EmptyState
            title={q ? "No matching companies" : "No companies yet"}
            description="Add the organizations behind your leads, deals and clients."
            action={canWrite && !q ? <LinkButton href={`/w/${slug}/companies/new`}>Add company</LinkButton> : null}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Domain</Th>
                <Th>Industry</Th>
                <Th className="text-right">Contacts</Th>
                <Th className="text-right">Deals</Th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => (
                <tr key={c.id} className="hover:bg-canvas">
                  <Td>
                    <Link href={`/w/${slug}/companies/${c.id}`} className="font-medium hover:underline">
                      {c.name}
                    </Link>
                    {c.client ? (
                      <Badge tone="positive" className="ml-2">
                        Client
                      </Badge>
                    ) : null}
                  </Td>
                  <Td className="text-muted">{c.domain ?? "—"}</Td>
                  <Td className="text-muted">{c.industry ?? "—"}</Td>
                  <Td className="tabular text-right">{c._count.contacts}</Td>
                  <Td className="tabular text-right">{c._count.deals}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
