import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { findCompanyDuplicates, getCompany } from "@/modules/crm/service";
import { memberOptions } from "@/modules/members/service";
import { CompanyForm } from "@/components/record-forms";
import { ActionButton } from "@/components/action-button";
import { DealStatusBadge, personName } from "@/components/display";
import { Timeline, TaskPanel } from "@/components/timeline";
import { ActionForm, SelectField, SubmitButton } from "@/components/form";
import { Badge, Card, CardHeader, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { archiveRecordAction, deleteRecordAction, markAsClientAction, updateCompanyAction } from "../../_actions/crm";

export const dynamic = "force-dynamic";

export default async function CompanyPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await requireWorkspace(slug);
  const [company, members] = await Promise.all([getCompany(ctx, id), memberOptions(ctx)]);
  const duplicates = await findCompanyDuplicates(ctx, company.name, company.domain, company.id);
  const canWrite = ctx.permissions.has("crm.write");
  return (
    <>
      <PageHeader
        title={company.name}
        description={[company.domain, company.industry].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {company.client ? (
              <LinkButton variant="secondary" href={`/w/${slug}/clients/${company.client.id}`}>
                View client
              </LinkButton>
            ) : null}
            {canWrite ? (
              <LinkButton href={`/w/${slug}/deals/new?companyId=${company.id}`}>New deal</LinkButton>
            ) : null}
          </>
        }
      />
      {company.archivedAt ? (
        <div className="mb-4">
          <Notice tone="warning">This company is archived. It is hidden from lists and pickers.</Notice>
        </div>
      ) : null}
      {duplicates.length > 0 ? (
        <div className="mb-4">
          <Notice tone="warning">
            Possible duplicate{duplicates.length > 1 ? "s" : ""}:{" "}
            {duplicates.map((d, i) => (
              <span key={d.id}>
                {i > 0 ? ", " : ""}
                <Link className="underline" href={`/w/${slug}/companies/${d.id}`}>
                  {d.name}
                </Link>
              </span>
            ))}
            . Merging is not available yet; archive the one you do not need.
          </Notice>
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <CompanyForm
                action={updateCompanyAction.bind(null, slug, company.id, company.version)}
                values={company}
                members={members}
                submitLabel="Save company"
                disabled={!canWrite}
              />
            </div>
          </Card>
          <TaskPanel ctx={ctx} entity={{ kind: "company", id: company.id }} />
          <Timeline ctx={ctx} entity={{ kind: "company", id: company.id }} />
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Contacts"
              actions={canWrite ? <LinkButton size="sm" variant="secondary" href={`/w/${slug}/contacts/new?companyId=${company.id}`}>Add</LinkButton> : null}
            />
            <ul className="divide-y divide-line text-sm">
              {company.contacts.length === 0 ? <li className="px-5 py-3 text-muted">No contacts.</li> : null}
              {company.contacts.map((c) => (
                <li key={c.id} className="px-5 py-2.5">
                  <Link href={`/w/${slug}/contacts/${c.id}`} className="font-medium hover:underline">
                    {personName(c)}
                  </Link>
                  {c.jobTitle ? <span className="text-muted"> · {c.jobTitle}</span> : null}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Deals" />
            <ul className="divide-y divide-line text-sm">
              {company.deals.length === 0 ? <li className="px-5 py-3 text-muted">No deals.</li> : null}
              {company.deals.map((d) => (
                <li key={d.id} className="flex items-center gap-2 px-5 py-2.5">
                  <Link href={`/w/${slug}/deals/${d.id}`} className="flex-1 font-medium hover:underline">
                    {d.title}
                  </Link>
                  <span className="text-xs text-muted">{d.stage.name}</span>
                  <DealStatusBadge status={d.status} />
                </li>
              ))}
            </ul>
          </Card>
          {!company.client && canWrite ? (
            <Card className="p-5">
              <h2 className="mb-3 font-semibold">Mark as client</h2>
              <ActionForm action={markAsClientAction.bind(null, slug, { companyId: company.id })} className="space-y-3">
                <SelectField
                  name="status"
                  label="Status"
                  options={[
                    { value: "ACTIVE", label: "Active" },
                    { value: "PAUSED", label: "Paused" },
                  ]}
                />
                <SubmitButton size="sm">Mark as client</SubmitButton>
              </ActionForm>
            </Card>
          ) : company.client ? (
            <Card className="p-5 text-sm">
              <Badge tone="positive">Client</Badge> <span className="text-muted">({company.client.status.toLowerCase()})</span>
            </Card>
          ) : null}
          <Card className="space-y-3 p-5">
            <h2 className="font-semibold">Manage</h2>
            <div className="flex flex-wrap gap-2">
              {ctx.permissions.has("crm.archive") ? (
                <ActionButton variant="secondary" size="sm" action={archiveRecordAction.bind(null, slug, "company", company.id, !company.archivedAt)}>
                  {company.archivedAt ? "Restore" : "Archive"}
                </ActionButton>
              ) : null}
              {ctx.permissions.has("crm.delete") ? (
                <ActionButton variant="danger" size="sm" action={deleteRecordAction.bind(null, slug, "company", company.id)} confirmText="Click again to delete">
                  Delete
                </ActionButton>
              ) : null}
            </div>
            <p className="text-xs text-faint">Deleted records stay restorable by an administrator for 30 days (database only).</p>
          </Card>
        </div>
      </div>
    </>
  );
}
