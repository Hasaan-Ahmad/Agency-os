"use client";
// Create/edit forms for CRM records. Server Actions do all validation.
import type { ActionResult } from "@/platform/errors";
import { ActionForm, SelectField, SubmitButton, TextAreaField, TextField } from "./form";

type FormAction = (state: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;
type Option = { value: string; label: string };
const v = (x: string | null | undefined) => x ?? "";
const withNone = (options: Option[], label = "— None —") => [{ value: "", label }, ...options];

export function CompanyForm({
  action,
  values = {},
  members,
  submitLabel,
  disabled,
}: {
  action: FormAction;
  values?: Partial<Record<"name" | "website" | "domain" | "industry" | "sizeBand" | "phone" | "address" | "ownerUserId" | "notes", string | null>>;
  members: Option[];
  submitLabel: string;
  disabled?: boolean;
}) {
  return (
    <ActionForm action={action} className="space-y-5">
      <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label="Name" defaultValue={v(values.name)} required className="sm:col-span-2" />
        <TextField name="website" label="Website" defaultValue={v(values.website)} placeholder="https://example.com" />
        <TextField name="domain" label="Domain" defaultValue={v(values.domain)} hint="Taken from the website when empty. Used to spot duplicates." />
        <TextField name="industry" label="Industry" defaultValue={v(values.industry)} />
        <SelectField
          name="sizeBand"
          label="Size"
          defaultValue={v(values.sizeBand)}
          options={withNone(["1-10", "11-50", "51-200", "201-1000", "1000+"].map((s) => ({ value: s, label: `${s} people` })))}
        />
        <TextField name="phone" label="Phone" defaultValue={v(values.phone)} />
        <SelectField name="ownerUserId" label="Owner" defaultValue={v(values.ownerUserId)} options={withNone(members)} />
        <TextAreaField name="address" label="Address" defaultValue={v(values.address)} rows={2} className="sm:col-span-2" />
        <TextAreaField name="notes" label="Notes" defaultValue={v(values.notes)} rows={3} className="sm:col-span-2" />
      </fieldset>
      {disabled ? null : <SubmitButton>{submitLabel}</SubmitButton>}
    </ActionForm>
  );
}

export function ContactForm({
  action,
  values = {},
  members,
  companies,
  submitLabel,
  disabled,
}: {
  action: FormAction;
  values?: Partial<Record<"firstName" | "lastName" | "email" | "phone" | "jobTitle" | "companyId" | "ownerUserId" | "notes", string | null>>;
  members: Option[];
  companies: Option[];
  submitLabel: string;
  disabled?: boolean;
}) {
  return (
    <ActionForm action={action} className="space-y-5">
      <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
        <TextField name="firstName" label="First name" defaultValue={v(values.firstName)} required />
        <TextField name="lastName" label="Last name" defaultValue={v(values.lastName)} />
        <TextField name="email" label="Email" type="email" defaultValue={v(values.email)} hint="Must be unique in this workspace." />
        <TextField name="phone" label="Phone" defaultValue={v(values.phone)} />
        <TextField name="jobTitle" label="Job title" defaultValue={v(values.jobTitle)} />
        <SelectField name="companyId" label="Company" defaultValue={v(values.companyId)} options={withNone(companies)} />
        <SelectField name="ownerUserId" label="Owner" defaultValue={v(values.ownerUserId)} options={withNone(members)} />
        <TextAreaField name="notes" label="Notes" defaultValue={v(values.notes)} rows={3} className="sm:col-span-2" />
      </fieldset>
      {disabled ? null : <SubmitButton>{submitLabel}</SubmitButton>}
    </ActionForm>
  );
}

export const LEAD_SOURCE_OPTIONS: Option[] = [
  { value: "MANUAL", label: "Manual" },
  { value: "WEBSITE_FORM", label: "Website form" },
  { value: "REFERRAL", label: "Referral" },
  { value: "SOCIAL", label: "Social" },
  { value: "EVENT", label: "Event" },
  { value: "IMPORT", label: "Import" },
  { value: "OTHER", label: "Other" },
];

export function LeadForm({
  action,
  values = {},
  members,
  submitLabel,
  disabled,
  notesOnly,
}: {
  action: FormAction;
  values?: Partial<Record<"fullName" | "email" | "phone" | "companyName" | "source" | "sourceDetail" | "ownerUserId" | "notes", string | null>>;
  members: Option[];
  submitLabel: string;
  disabled?: boolean;
  /** Converted leads keep their captured details (INV-08). */
  notesOnly?: boolean;
}) {
  return (
    <ActionForm action={action} className="space-y-5">
      <fieldset disabled={disabled || notesOnly} className="grid gap-4 sm:grid-cols-2">
        <TextField name="fullName" label="Full name" defaultValue={v(values.fullName)} required />
        <TextField name="email" label="Email" type="email" defaultValue={v(values.email)} />
        <TextField name="phone" label="Phone" defaultValue={v(values.phone)} />
        <TextField name="companyName" label="Company" defaultValue={v(values.companyName)} />
        <SelectField name="source" label="Source" defaultValue={values.source ?? "MANUAL"} options={LEAD_SOURCE_OPTIONS} />
        <TextField name="sourceDetail" label="Source detail" defaultValue={v(values.sourceDetail)} placeholder="e.g. referred by Sam" />
        <SelectField name="ownerUserId" label="Owner" defaultValue={v(values.ownerUserId)} options={withNone(members)} />
      </fieldset>
      {notesOnly ? (
        <>
          {/* Disabled fields are not submitted; the service ignores them for converted leads anyway. */}
          <input type="hidden" name="fullName" value={v(values.fullName)} />
        </>
      ) : null}
      <fieldset disabled={disabled}>
        <TextAreaField name="notes" label="Notes" defaultValue={v(values.notes)} rows={3} />
      </fieldset>
      {disabled ? null : <SubmitButton>{submitLabel}</SubmitButton>}
    </ActionForm>
  );
}

export function DealForm({
  action,
  values = {},
  members,
  companies,
  contacts,
  clients,
  currencies,
  stages,
  pipelines,
  submitLabel,
  disabled,
}: {
  action: FormAction;
  values?: Partial<
    Record<
      "title" | "valueAmount" | "currency" | "expectedCloseDate" | "ownerUserId" | "companyId" | "primaryContactId" | "clientId" | "notes" | "stageId",
      string | null
    >
  >;
  members: Option[];
  companies: Option[];
  contacts: Option[];
  clients: Option[];
  currencies: Option[];
  /** Only for new deals; existing deals change stage on the board or the stage form. */
  stages?: Option[];
  pipelines?: Option[];
  submitLabel: string;
  disabled?: boolean;
}) {
  return (
    <ActionForm action={action} className="space-y-5">
      <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
        <TextField name="title" label="Title" defaultValue={v(values.title)} required className="sm:col-span-2" />
        {pipelines && pipelines.length > 1 ? <SelectField name="pipelineId" label="Pipeline" options={pipelines} /> : null}
        {stages ? <SelectField name="stageId" label="Stage" defaultValue={v(values.stageId)} options={stages} /> : null}
        <TextField name="valueAmount" label="Value" inputMode="decimal" defaultValue={v(values.valueAmount)} hint="Leave empty if unknown." />
        <SelectField name="currency" label="Currency" defaultValue={v(values.currency)} options={currencies} />
        <TextField name="expectedCloseDate" label="Expected close" type="date" defaultValue={v(values.expectedCloseDate)} />
        <SelectField name="ownerUserId" label="Owner" defaultValue={v(values.ownerUserId)} options={withNone(members)} />
        <SelectField name="companyId" label="Company" defaultValue={v(values.companyId)} options={withNone(companies)} />
        <SelectField name="primaryContactId" label="Primary contact" defaultValue={v(values.primaryContactId)} options={withNone(contacts)} />
        <SelectField name="clientId" label="Client" defaultValue={v(values.clientId)} options={withNone(clients)} hint="For upsells to existing clients." />
        <TextAreaField name="notes" label="Notes" defaultValue={v(values.notes)} rows={3} className="sm:col-span-2" />
      </fieldset>
      {disabled ? null : <SubmitButton>{submitLabel}</SubmitButton>}
    </ActionForm>
  );
}
