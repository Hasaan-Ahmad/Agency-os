"use server";
// Server Actions for CRM records, leads, deals, activities and tasks.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/platform/auth/session";
import { runAction } from "@/platform/action";
import type { ActionResult } from "@/platform/errors";
import { formToObject } from "@/platform/validation";
import {
  createCompany,
  createContact,
  markAsClient,
  setArchived,
  softDelete,
  updateClient,
  updateCompany,
  updateContact,
  type CompanyInput,
  type ContactInput,
} from "@/modules/crm/service";
import { convertLead, createLead, setLeadStatus, updateLead, type LeadInput } from "@/modules/leads/service";
import { createDeal, deleteDeal, moveDeal, setDealArchived, updateDeal, type DealInput, type MoveInput } from "@/modules/deals/service";
import { deleteActivity, editActivity, logActivity, type ActivityInput, type EntityRef } from "@/modules/activities/service";
import { createTask, deleteTask, setTaskStatus, type TaskInput } from "@/modules/tasks/service";

type Result = Promise<ActionResult<unknown>>;
const form = <T,>(fd: FormData) => formToObject(fd) as T;
const PATH: Record<EntityRef["kind"], string> = { company: "companies", contact: "contacts", deal: "deals", lead: "leads", client: "clients" };
const refresh = (slug: string, ref?: EntityRef) => {
  if (ref) revalidatePath(`/w/${slug}/${PATH[ref.kind]}/${ref.id}`);
  revalidatePath(`/w/${slug}`, "layout");
};

// ── Companies and contacts ───────────────────────────────────────────────

export async function createCompanyAction(slug: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const company = await createCompany(ctx, form<CompanyInput>(fd));
    redirect(`/w/${slug}/companies/${company.id}`);
  });
}

export async function updateCompanyAction(slug: string, id: string, version: number, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await updateCompany(ctx, id, version, form<CompanyInput>(fd));
    refresh(slug, { kind: "company", id });
  }, "Company saved.");
}

export async function createContactAction(slug: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const contact = await createContact(ctx, form<ContactInput>(fd));
    redirect(`/w/${slug}/contacts/${contact.id}`);
  });
}

export async function updateContactAction(slug: string, id: string, version: number, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await updateContact(ctx, id, version, form<ContactInput>(fd));
    refresh(slug, { kind: "contact", id });
  }, "Contact saved.");
}

export async function archiveRecordAction(slug: string, kind: "company" | "contact", id: string, archived: boolean, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await setArchived(ctx, kind, id, archived);
    refresh(slug, { kind, id });
  }, archived ? "Archived." : "Restored.");
}

export async function deleteRecordAction(slug: string, kind: "company" | "contact", id: string, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await softDelete(ctx, kind, id);
    revalidatePath(`/w/${slug}`, "layout");
    redirect(`/w/${slug}/${PATH[kind]}`);
  });
}

export async function markAsClientAction(slug: string, party: { companyId?: string; contactId?: string }, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const client = await markAsClient(ctx, party, formToObject(fd));
    redirect(`/w/${slug}/clients/${client.id}`);
  });
}

export async function updateClientAction(slug: string, id: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await updateClient(ctx, id, formToObject(fd));
    refresh(slug, { kind: "client", id });
  }, "Client saved.");
}

// ── Leads ────────────────────────────────────────────────────────────────

export async function createLeadAction(slug: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const lead = await createLead(ctx, form<LeadInput>(fd));
    redirect(`/w/${slug}/leads/${lead.id}`);
  });
}

export async function updateLeadAction(slug: string, id: string, version: number, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await updateLead(ctx, id, version, form<LeadInput>(fd));
    refresh(slug, { kind: "lead", id });
  }, "Lead saved.");
}

export async function setLeadStatusAction(slug: string, id: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const status = String(fd.get("status")) as "NEW" | "WORKING" | "DISQUALIFIED";
    await setLeadStatus(ctx, id, status, String(fd.get("reason") ?? ""));
    refresh(slug, { kind: "lead", id });
  }, "Status updated.");
}

export async function convertLeadAction(slug: string, id: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const o = formToObject(fd);
    const createDeal = o.createDeal === "on";
    const result = await convertLead(ctx, id, {
      contact: String(o.contact ?? "new") as "new",
      company: String(o.company ?? "none") as "none",
      createDeal,
      deal: createDeal
        ? { title: String(o.dealTitle ?? ""), valueAmount: String(o.dealValue ?? ""), currency: String(o.dealCurrency ?? "") }
        : undefined,
    });
    revalidatePath(`/w/${slug}`, "layout");
    redirect(result.dealId ? `/w/${slug}/deals/${result.dealId}` : `/w/${slug}/contacts/${result.contactId}`);
  });
}

// ── Deals ────────────────────────────────────────────────────────────────

export async function createDealAction(slug: string, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const deal = await createDeal(ctx, form<DealInput & { pipelineId?: string }>(fd));
    redirect(`/w/${slug}/deals/${deal.id}`);
  });
}

export async function updateDealAction(slug: string, id: string, version: number, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await updateDeal(ctx, id, version, form<DealInput>(fd));
    refresh(slug, { kind: "deal", id });
  }, "Deal saved.");
}

/** Board drag-and-drop and the stage form on the deal page. */
export async function moveDealAction(slug: string, input: MoveInput): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const result = await moveDeal(ctx, input);
    refresh(slug, { kind: "deal", id: input.dealId });
    return result;
  });
}

export async function changeStageAction(slug: string, dealId: string, version: number, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await moveDeal(ctx, {
      dealId,
      toStageId: String(fd.get("stageId")),
      expectedVersion: version,
      lostReason: String(fd.get("lostReason") ?? "") || null,
      source: "FORM",
    });
    refresh(slug, { kind: "deal", id: dealId });
  }, "Stage updated.");
}

export async function archiveDealAction(slug: string, id: string, archived: boolean, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await setDealArchived(ctx, id, archived);
    refresh(slug, { kind: "deal", id });
  }, archived ? "Deal archived." : "Deal restored.");
}

export async function deleteDealAction(slug: string, id: string, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await deleteDeal(ctx, id);
    revalidatePath(`/w/${slug}`, "layout");
    redirect(`/w/${slug}/deals`);
  });
}

// ── Activities and tasks ─────────────────────────────────────────────────

export async function logActivityAction(slug: string, ref: EntityRef, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await logActivity(ctx, [ref], form<ActivityInput>(fd));
    refresh(slug, ref);
  }, "Activity logged.");
}

export async function editActivityAction(slug: string, id: string, ref: EntityRef | null, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await editActivity(ctx, id, { subject: String(fd.get("subject") ?? ""), description: String(fd.get("description") ?? "") });
    refresh(slug, ref ?? undefined);
  }, "Activity updated.");
}

export async function deleteActivityAction(slug: string, id: string, ref: EntityRef | null, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await deleteActivity(ctx, id);
    refresh(slug, ref ?? undefined);
  }, "Activity deleted.");
}

export async function createTaskAction(slug: string, ref: EntityRef | null, _prev: unknown, fd: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await createTask(ctx, form<TaskInput>(fd), ref ?? undefined);
    refresh(slug, ref ?? undefined);
  }, "Task added.");
}

export async function setTaskStatusAction(slug: string, id: string, status: "OPEN" | "COMPLETED" | "CANCELLED"): Promise<void> {
  const ctx = await requireWorkspace(slug);
  await setTaskStatus(ctx, id, status);
  revalidatePath(`/w/${slug}`, "layout");
}

export async function deleteTaskAction(slug: string, id: string, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await deleteTask(ctx, id);
    revalidatePath(`/w/${slug}`, "layout");
  });
}
