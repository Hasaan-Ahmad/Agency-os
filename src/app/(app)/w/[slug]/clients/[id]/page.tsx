import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { clientDisplayName, getClient } from "@/modules/crm/service";
import { memberOptions } from "@/modules/members/service";
import { DealStatusBadge, personName } from "@/components/display";
import { Timeline, TaskPanel } from "@/components/timeline";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { Card, CardHeader, LinkButton, PageHeader } from "@/components/ui/primitives";
import { updateClientAction } from "../../_actions/crm";

export const dynamic = "force-dynamic";

export default async function ClientPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await requireWorkspace(slug);
  const [client, members] = await Promise.all([getClient(ctx, id), memberOptions(ctx)]);
  const canWrite = ctx.permissions.has("crm.write");
  const party = client.company
    ? { href: `/w/${slug}/companies/${client.company.id}`, label: "Company record" }
    : client.contact
      ? { href: `/w/${slug}/contacts/${client.contact.id}`, label: "Contact record" }
      : null;
  return (
    <>
      <PageHeader
        title={clientDisplayName(client)}
        description="Client"
        actions={
          <>
            {party ? (
              <LinkButton variant="secondary" href={party.href}>
                {party.label}
              </LinkButton>
            ) : null}
            <LinkButton variant="secondary" href={`/w/${slug}/analytics?client=${client.id}`}>
              Marketing analytics
            </LinkButton>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Client details" />
            <ActionForm action={updateClientAction.bind(null, slug, client.id)} className="grid gap-4 p-5 sm:grid-cols-2">
              <fieldset disabled={!canWrite} className="contents">
                <SelectField
                  name="status"
                  label="Status"
                  defaultValue={client.status}
                  options={[
                    { value: "ACTIVE", label: "Active" },
                    { value: "PAUSED", label: "Paused" },
                    { value: "FORMER", label: "Former" },
                  ]}
                />
                <TextField name="clientSince" label="Client since" type="date" defaultValue={client.clientSince?.toISOString().slice(0, 10) ?? ""} />
                <SelectField
                  name="accountManagerUserId"
                  label="Account manager"
                  defaultValue={client.accountManagerUserId ?? ""}
                  options={[{ value: "", label: "— None —" }, ...members]}
                />
                <TextAreaField name="notes" label="Notes" defaultValue={client.notes ?? ""} rows={3} className="sm:col-span-2" />
              </fieldset>
              {canWrite ? (
                <div>
                  <SubmitButton>Save</SubmitButton>
                </div>
              ) : null}
            </ActionForm>
          </Card>
          <TaskPanel ctx={ctx} entity={{ kind: "client", id: client.id }} />
          <Timeline ctx={ctx} entity={{ kind: "client", id: client.id }} />
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Marketing accounts"
              actions={
                ctx.permissions.has("analytics.accounts.manage") ? (
                  <LinkButton size="sm" variant="secondary" href={`/w/${slug}/analytics/accounts/new?clientId=${client.id}`}>
                    Add
                  </LinkButton>
                ) : null
              }
            />
            <ul className="divide-y divide-line text-sm">
              {client.marketingAccounts.length === 0 ? <li className="px-5 py-3 text-muted">No accounts linked.</li> : null}
              {client.marketingAccounts.map((a) => (
                <li key={a.id} className="px-5 py-2.5">
                  <Link href={`/w/${slug}/analytics/accounts/${a.id}`} className="font-medium hover:underline">
                    {a.name}
                  </Link>
                  <span className="text-muted"> · {a.platform.toLowerCase()}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Deals" />
            <ul className="divide-y divide-line text-sm">
              {client.deals.length === 0 ? <li className="px-5 py-3 text-muted">No deals.</li> : null}
              {client.deals.map((d) => (
                <li key={d.id} className="flex items-center gap-2 px-5 py-2.5">
                  <Link href={`/w/${slug}/deals/${d.id}`} className="flex-1 font-medium hover:underline">
                    {d.title}
                  </Link>
                  <DealStatusBadge status={d.status} />
                </li>
              ))}
            </ul>
          </Card>
          {client.company ? (
            <Card>
              <CardHeader title="People" />
              <ul className="divide-y divide-line text-sm">
                {client.company.contacts.map((c) => (
                  <li key={c.id} className="px-5 py-2.5">
                    <Link href={`/w/${slug}/contacts/${c.id}`} className="hover:underline">
                      {personName(c)}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
