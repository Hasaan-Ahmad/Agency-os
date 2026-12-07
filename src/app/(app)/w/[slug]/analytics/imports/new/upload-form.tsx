"use client";
import type { ActionResult } from "@/platform/errors";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/form";

export function UploadForm({
  action,
  datasets,
  defaultDataset,
  maxMb,
}: {
  action: (state: ActionResult<unknown> | null, formData: FormData) => Promise<ActionResult<unknown>>;
  datasets: { value: string; label: string }[];
  defaultDataset?: string;
  maxMb: number;
}) {
  return (
    <ActionForm action={action} className="space-y-4">
      <SelectField name="datasetId" label="Account and dataset" defaultValue={defaultDataset} options={datasets} />
      <TextField name="file" label="CSV file" type="file" accept=".csv,.tsv,.txt,text/csv" required hint={`Up to ${maxMb} MB and 50,000 rows. Excel files: save as CSV first.`} />
      <SubmitButton pendingText="Reading file…">Upload and detect columns</SubmitButton>
    </ActionForm>
  );
}
