"use server";
// Server Actions for marketing accounts, manual entry and CSV imports.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/platform/auth/session";
import { runAction } from "@/platform/action";
import { ValidationError, type ActionResult } from "@/platform/errors";
import { formToObject } from "@/platform/validation";
import { createAccount, createDataset, recordManual, setAccountArchived, updateAccount, type AccountInput } from "@/modules/analytics/service";
import { cancelImport, commitImport, revertImport, saveMappingAndValidate, startImport } from "@/modules/ingestion/service";

type Result = Promise<ActionResult<unknown>>;
const base = (slug: string) => `/w/${slug}/analytics`;

export async function createAccountAction(slug: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const account = await createAccount(ctx, formToObject(fd) as AccountInput);
    redirect(`${base(slug)}/accounts/${account.id}`);
  });
}

export async function updateAccountAction(slug: string, id: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await updateAccount(ctx, id, formToObject(fd) as AccountInput);
    revalidatePath(base(slug), "layout");
  }, "Account saved.");
}

export async function archiveAccountAction(slug: string, id: string, archived: boolean, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await setAccountArchived(ctx, id, archived);
    revalidatePath(base(slug), "layout");
  }, archived ? "Account archived." : "Account restored.");
}

export async function createDatasetAction(slug: string, accountId: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await createDataset(ctx, accountId, String(fd.get("name") ?? ""));
    revalidatePath(`${base(slug)}/accounts/${accountId}`);
  }, "Dataset added.");
}

export async function recordManualAction(slug: string, accountId: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const o = formToObject(fd) as Record<string, string>;
    await recordManual(ctx, {
      datasetId: o.datasetId ?? "",
      metricKey: o.metricKey ?? "",
      periodStart: o.periodStart ?? "",
      periodEnd: o.periodEnd || o.periodStart || "",
      value: o.value ?? "",
    });
    revalidatePath(`${base(slug)}/accounts/${accountId}`);
    revalidatePath(base(slug));
  }, "Value saved. It replaces any earlier value for the same metric and dates.");
}

export async function uploadImportAction(slug: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new ValidationError("Choose a CSV file.", { file: "Choose a file" });
    const batch = await startImport(ctx, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, String(fd.get("datasetId") ?? ""));
    redirect(`${base(slug)}/imports/${batch.id}`);
  });
}

/** Mapping form → mapping JSON (columns[<header>] = role or metric:<key>). */
export async function saveMappingAction(slug: string, batchId: string, headers: string[], _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const columns: Record<string, { role: string; metricKey?: string }> = {};
    headers.forEach((h, i) => {
      const value = String(fd.get(`col_${i}`) ?? "ignore");
      columns[h] = value.startsWith("metric:") ? { role: "metric", metricKey: value.slice(7) } : { role: value };
    });
    const get = (k: string) => {
      const v = String(fd.get(k) ?? "").trim();
      return v ? v : undefined;
    };
    await saveMappingAndValidate(
      ctx,
      batchId,
      {
        adapterId: get("adapterId"),
        columns,
        dateFormat: get("dateFormat") ?? "auto",
        periodStart: get("periodStart"),
        periodEnd: get("periodEnd"),
        currency: get("currency"),
        inFileDuplicates: get("inFileDuplicates") ?? "block",
        defaultContentType: get("defaultContentType") ?? "OTHER",
      },
      { saveTemplateAs: get("templateName") },
    );
    revalidatePath(`${base(slug)}/imports/${batchId}`);
  }, "Checked every row. Review the summary below.");
}

export async function commitImportAction(slug: string, batchId: string, version: number, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const policy = String(fd.get("conflictPolicy") ?? "SUPERSEDE") === "KEEP_EXISTING" ? "KEEP_EXISTING" : "SUPERSEDE";
    await commitImport(ctx, batchId, { conflictPolicy: policy, expectedVersion: version });
    revalidatePath(base(slug), "layout");
  }, "Import completed.");
}

export async function cancelImportAction(slug: string, batchId: string, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await cancelImport(ctx, batchId);
    revalidatePath(`${base(slug)}/imports`, "layout");
  }, "Import cancelled.");
}

export async function revertImportAction(slug: string, batchId: string, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const r = await revertImport(ctx, batchId);
    revalidatePath(base(slug), "layout");
    return r;
  }, "Import reverted. Values it replaced are current again.");
}
