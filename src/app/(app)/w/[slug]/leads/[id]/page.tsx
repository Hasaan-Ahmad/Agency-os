import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { conversionMatches } from "@/modules/leads/service";
import { memberOptions } from "@/modules/members/service";
import { CURRENCIES } from "@/shared/currencies";
import { LeadForm } from "@/components/record-forms";
import { LEAD_SOURCE_LABEL, LeadStatusBadge, formatDate, personName } from "@/components/display";
import { Timeline, TaskPanel } from "@/components/timeline";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";
import { Card, CardHeader, Notice, PageHeader } from "@/components/ui/primitives";
import { convertLeadAction, setLeadStatusAction, updateLeadAction } from "../../_actions/crm";
import { ConvertForm } from "./convert-form";

export const dynamic = "force-dynamic";

export default async function LeadPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const ctx = await requireWorkspace(slug);
  const [{ lead, contacts, companies }, members] = await Promise.all([conversionMatches(ctx, id), memberOptions(ctx)]);
  const canWrite = ctx.permissions.has("crm.write");
  const converted = lead.status === "CONVERTED";
  return (
    <>
      <PageHeader
        title={lead.fullName}
        description={
          <span className="inline-flex items-center gap-2">
            <LeadStatusBadge status={lead.status} /> {LEAD_SOURCE_LABEL[lead.source]}
            {lead.sourceDetail ? ` · ${lead.sourceDetail}` : ""} · captured {formatDate(lead.createdAt)}
          </span>
        }
      />
      {converted ? (
        <div className="mb-4">
          <Notice tone="positive">
            Converted on {formatDate(lead.convertedAt)}
            {lead.convertedContact ? (
              <>
                {" "}
                → contact{" "}
                <Link className="underline" href={`/w/${slug}/contacts/${lead.convertedContact.id}`}>
                  {personName(lead.convertedContact)}
                </Link>
              </>
            ) : null}
            {lead.convertedCompany ? (
              <>
                , company{" "}
                <Link className="underline" href={`/w/${slug}/companies/${lead.convertedCompany.id}`}>
                  {lead.convertedCompany.name}
                </Link>
              </>
            ) : null}
            {lead.convertedDeal ? (
              <>
                , deal{" "}
                <Link className="underline" href={`/w/${slug}/deals/${lead.convertedDeal.id}`}>
                  {lead.convertedDeal.title}
                </Link>
              </>
            ) : null}
            . The captured details are kept as they were.
          </Notice>
        </div>
      ) : null}
      {lead.status === "DISQUALIFIED" ? (
        <div className="mb-4">
          <Notice tone="warning">Disqualified: {lead.disqualifyReason}</Notice>
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <LeadForm
                action={updateLeadAction.bind(null, slug, lead.id, lead.version)}
                values={lead}
                members={members}
                submitLabel="Save lead"
                disabled={!canWrite}
                notesOnly={converted}
              />
            </div>
          </Card>
          <TaskPanel ctx={ctx} entity={{ kind: "lead", id: lead.id }} />
          <Timeline ctx={ctx} entity={{ kind: "lead", id: lead.id }} />
        </div>
        <div className="space-y-6">
          {!converted && lead.status !== "DISQUALIFIED" && ctx.permissions.has("leads.convert") ? (
            <Card>
              <CardHeader title="Convert" description="Matching records are offered first so you don't create duplicates." />
              <div className="p-5">
                <ConvertForm
                  action={convertLeadAction.bind(null, slug, lead.id)}
                  contacts={contacts.map((c) => ({ id: c.id, label: `${personName(c)}${c.email ? ` <${c.email}>` : ""}`, reason: c.reason }))}
                  companies={companies.map((c) => ({ id: c.id, label: `${c.name}${c.domain ? ` (${c.domain})` : ""}`, reason: c.reason }))}
                  companyName={lead.companyName}
                  defaultTitle={`${lead.companyName ?? lead.fullName} — opportunity`}
                  currencies={CURRENCIES.map((c) => ({ value: c.code, label: c.code }))}
                  defaultCurrency={ctx.settings.defaultCurrency}
                />
              </div>
            </Card>
          ) : null}
          {!converted && canWrite ? (
            <Card>
              <CardHeader title="Status" />
              <ActionForm action={setLeadStatusAction.bind(null, slug, lead.id)} className="space-y-3 p-5">
                <SelectField
                  name="status"
                  label="Status"
                  defaultValue={lead.status}
                  options={[
                    { value: "NEW", label: "New" },
                    { value: "WORKING", label: "Working" },
                    { value: "DISQUALIFIED", label: "Disqualified" },
                  ]}
                />
                <TextField name="reason" label="Reason (when disqualifying)" defaultValue={lead.disqualifyReason ?? ""} />
                <SubmitButton size="sm">Update status</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
