"use client";
import type { ActionResult } from "@/platform/errors";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";

const PLATFORMS = [
  ["WEBSITE", "Website"],
  ["INSTAGRAM", "Instagram"],
  ["FACEBOOK", "Facebook"],
  ["TIKTOK", "TikTok"],
  ["YOUTUBE", "YouTube"],
  ["LINKEDIN", "LinkedIn"],
  ["X", "X"],
  ["NEWSLETTER", "Newsletter"],
  ["STORE", "Online store"],
  ["OTHER", "Other"],
] as const;

export function AccountForm({
  action,
  values = {},
  clients,
  currencies,
  submitLabel,
  disabled,
}: {
  action: (state: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;
  values?: Partial<Record<"name" | "platform" | "handleOrUrl" | "clientId" | "reportingTimezone" | "currency", string | null>>;
  clients: { value: string; label: string }[];
  currencies: { value: string; label: string }[];
  submitLabel: string;
  disabled?: boolean;
}) {
  return (
    <ActionForm action={action} className="space-y-5">
      <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
        <TextField name="name" label="Name" defaultValue={values.name ?? ""} required placeholder="e.g. Acme website" />
        <SelectField name="platform" label="Platform" defaultValue={values.platform ?? "WEBSITE"} options={PLATFORMS.map(([value, label]) => ({ value, label }))} />
        <TextField name="handleOrUrl" label="URL or handle" defaultValue={values.handleOrUrl ?? ""} hint="Website base URL lets imports match page paths." />
        <SelectField name="clientId" label="Client" defaultValue={values.clientId ?? ""} options={[{ value: "", label: "— Agency's own —" }, ...clients]} />
        <TextField name="reportingTimezone" label="Reporting time zone" defaultValue={values.reportingTimezone ?? ""} hint="As set in the platform, e.g. Europe/London." />
        <SelectField name="currency" label="Revenue currency" defaultValue={values.currency ?? ""} options={[{ value: "", label: "— None —" }, ...currencies]} />
      </fieldset>
      {disabled ? null : <SubmitButton>{submitLabel}</SubmitButton>}
    </ActionForm>
  );
}
