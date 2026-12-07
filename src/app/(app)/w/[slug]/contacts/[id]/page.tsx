import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { getContact } from "@/modules/crm/service";
import { ContactForm } from "@/components/record-forms";
import { ActionButton } from "@/components/action-button";
import { DealStatusBadge, personName } from "@/components/display";
import { Timeline, TaskPanel } from "@/components/timeline";
import { ActionForm, SubmitButton } from "@/components/form";
import { Card, CardHeader, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { archiveRecordAction, deleteRecordAction, markAsClientAction, updateContactAction } from "../../_actions/crm";
import { pickerOptions } from "../../_lib/options";

export const dynamic = "force-dynamic";

export default async function ContactPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await requireWorkspace(slug);
  const [contact, options] = await Promise.all([getContact(ctx, id), pickerOptions(ctx)]);
  const canWrite = ctx.permissions.has("crm.write");
  return (
    <>
      <PageHeader
        title={personName(contact)}
        description={
          <>
            {contact.jobTitle ?? ""}
            {contact.company ? (
              <>
                {contact.jobTitle ? " at " : ""}
                <Link className="underline" href={`/w/${slug}/companies/${contact.company.id}`}>
                  {contact.company.name}
                </Link>
              </>
            ) : null}
          </>
        }
        actions={
          <>
            {contact.client ? (
              <LinkButton variant="secondary" href={`/w/${slug}/clients/${contact.client.id}`}>
                View client
              </LinkButton>
            ) : null}
            {canWrite ? (
              <LinkButton href={`/w/${slug}/deals/new?primaryContactId=${contact.id}${contact.companyId ? `&companyId=${contact.companyId}` : ""}`}>
                New deal
              </LinkButton>
            ) : null}
          </>
        }
      />
      {contact.archivedAt ? (
        <div className="mb-4">
          <Notice tone="warning">This contact is archived.</Notice>
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <ContactForm
                action={updateContactAction.bind(null, slug, contact.id, contact.version)}
                values={contact}
                members={options.members}
                companies={options.companies}
                submitLabel="Save contact"
                disabled={!canWrite}
              />
            </div>
          </Card>
          <TaskPanel ctx={ctx} entity={{ kind: "contact", id: contact.id }} />
          <Timeline ctx={ctx} entity={{ kind: "contact", id: contact.id }} />
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Deals" />
            <ul className="divide-y divide-line text-sm">
              {contact.deals.length === 0 ? <li className="px-5 py-3 text-muted">No deals.</li> : null}
              {contact.deals.map((d) => (
                <li key={d.id} className="flex items-center gap-2 px-5 py-2.5">
                  <Link href={`/w/${slug}/deals/${d.id}`} className="flex-1 font-medium hover:underline">
                    {d.title}
                  </Link>
                  <DealStatusBadge status={d.status} />
                </li>
              ))}
            </ul>
          </Card>
          {!contact.client && !contact.companyId && canWrite ? (
            <Card className="p-5">
              <h2 className="mb-1 font-semibold">Individual client?</h2>
              <p className="mb-3 text-sm text-muted">For clients without a company. Company clients are marked on the company.</p>
              <ActionForm action={markAsClientAction.bind(null, slug, { contactId: contact.id })}>
                <input type="hidden" name="status" value="ACTIVE" />
                <SubmitButton size="sm">Mark as client</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Manage</h2>
            <div className="flex flex-wrap gap-2">
              {ctx.permissions.has("crm.archive") ? (
                <ActionButton variant="secondary" size="sm" action={archiveRecordAction.bind(null, slug, "contact", contact.id, !contact.archivedAt)}>
                  {contact.archivedAt ? "Restore" : "Archive"}
                </ActionButton>
              ) : null}
              {ctx.permissions.has("crm.delete") ? (
                <ActionButton variant="danger" size="sm" action={deleteRecordAction.bind(null, slug, "contact", contact.id)} confirmText="Click again to delete">
                  Delete
                </ActionButton>
              ) : null}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
