import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { listContacts } from "@/modules/crm/service";
import { personName } from "@/components/display";
import { Badge, Card, EmptyState, Input, LinkButton, PageHeader, Table, Td, Th } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function ContactsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; archived?: string }> }) {
  const { slug } = await params;
  const { q, archived } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const contacts = await listContacts(ctx, { q, archived: archived === "1" });
  const canWrite = ctx.permissions.has("crm.write");
  return (
    <>
      <PageHeader
        title="Contacts"
        description="People at your prospects and clients."
        actions={
          <>
            {ctx.permissions.has("exports.crm") ? (
              <LinkButton variant="secondary" href={`/w/${slug}/export/contacts`} prefetch={false}>
                Export CSV
              </LinkButton>
            ) : null}
            {canWrite ? <LinkButton href={`/w/${slug}/contacts/new`}>New contact</LinkButton> : null}
          </>
        }
      />
      <form className="mb-4 flex flex-wrap items-center gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search name, email or title" className="max-w-xs" aria-label="Search contacts" />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" name="archived" value="1" defaultChecked={archived === "1"} /> Archived
        </label>
        <button className="text-sm text-accent hover:underline" type="submit">
          Apply
        </button>
      </form>
      <Card>
        {contacts.length === 0 ? (
          <EmptyState
            title={q ? "No matching contacts" : "No contacts yet"}
            description="Contacts are created here or when you convert a lead."
            action={canWrite && !q ? <LinkButton href={`/w/${slug}/contacts/new`}>Add contact</LinkButton> : null}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Company</Th>
                <Th>Email</Th>
                <Th>Phone</Th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((c) => (
                <tr key={c.id} className="hover:bg-canvas">
                  <Td>
                    <Link href={`/w/${slug}/contacts/${c.id}`} className="font-medium hover:underline">
                      {personName(c)}
                    </Link>
                    {c.jobTitle ? <span className="text-muted"> · {c.jobTitle}</span> : null}
                    {c.client ? (
                      <Badge tone="positive" className="ml-2">
                        Client
                      </Badge>
                    ) : null}
                  </Td>
                  <Td>
                    {c.company ? (
                      <Link href={`/w/${slug}/companies/${c.company.id}`} className="hover:underline">
                        {c.company.name}
                      </Link>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Td>
                  <Td className="text-muted">{c.email ?? "—"}</Td>
                  <Td className="text-muted">{c.phone ?? "—"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
