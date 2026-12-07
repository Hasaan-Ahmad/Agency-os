"use client";
import { useState } from "react";
import type { ActionResult } from "@/platform/errors";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";

type Match = { id: string; label: string; reason: string };

export function ConvertForm({
  action,
  contacts,
  companies,
  companyName,
  defaultTitle,
  currencies,
  defaultCurrency,
}: {
  action: (state: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;
  contacts: Match[];
  companies: Match[];
  companyName: string | null;
  defaultTitle: string;
  currencies: { value: string; label: string }[];
  defaultCurrency: string;
}) {
  const [createDeal, setCreateDeal] = useState(true);
  return (
    <ActionForm action={action} className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Contact</legend>
        {contacts.map((c) => (
          <label key={c.id} className="flex items-center gap-2 text-sm">
            <input type="radio" name="contact" value={c.id} defaultChecked={contacts[0]?.id === c.id} />
            Use existing: <span className="font-medium">{c.label}</span>
            <span className="text-xs text-warning">({c.reason})</span>
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="contact" value="new" defaultChecked={contacts.length === 0} /> Create a new contact
        </label>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Company</legend>
        {companies.map((c) => (
          <label key={c.id} className="flex items-center gap-2 text-sm">
            <input type="radio" name="company" value={c.id} defaultChecked={companies[0]?.id === c.id} />
            Use existing: <span className="font-medium">{c.label}</span>
            <span className="text-xs text-warning">({c.reason})</span>
          </label>
        ))}
        {companyName ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="company" value="new" defaultChecked={companies.length === 0} /> Create &ldquo;{companyName}&rdquo;
          </label>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="company" value="none" defaultChecked={companies.length === 0 && !companyName} /> No company
        </label>
      </fieldset>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="createDeal" checked={createDeal} onChange={(e) => setCreateDeal(e.target.checked)} /> Open a deal
      </label>
      {createDeal ? (
        <div className="grid gap-3 sm:grid-cols-[1fr_9rem_9rem]">
          <TextField name="dealTitle" label="Deal title" defaultValue={defaultTitle} />
          <TextField name="dealValue" label="Value" inputMode="decimal" />
          <SelectField name="dealCurrency" label="Currency" defaultValue={defaultCurrency} options={currencies} />
        </div>
      ) : null}
      <SubmitButton pendingText="Converting…">Convert lead</SubmitButton>
    </ActionForm>
  );
}
