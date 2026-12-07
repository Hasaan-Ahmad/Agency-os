"use server";
import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/platform/auth/session";
import { runAction } from "@/platform/action";
import type { ActionResult } from "@/platform/errors";
import { formToObject } from "@/platform/validation";
import { updateWorkspaceSettings } from "@/modules/settings/service";
import { addStage, deleteStage, moveStage, renamePipeline, updateStage } from "@/modules/deals/service";
import { createActivityType, setActivityTypeArchived } from "@/modules/activities/service";
import { changeMemberRole, inviteMember, removeMember, revokeInvitation } from "@/modules/members/service";

type Result = Promise<ActionResult<unknown>>;

const done = (slug: string, path: string) => revalidatePath(`/w/${slug}/settings${path}`);

export async function updateSettingsAction(slug: string, _prev: unknown, formData: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await updateWorkspaceSettings(ctx, formToObject(formData));
    revalidatePath(`/w/${slug}`, "layout");
  }, "Settings saved.");
}

// ── Pipeline (PIPELINE-001) ───────────────────────────────────────────────

export async function renamePipelineAction(slug: string, pipelineId: string, _prev: unknown, formData: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await renamePipeline(ctx, pipelineId, String(formData.get("name") ?? ""));
    done(slug, "/pipeline");
  }, "Pipeline renamed.");
}

export async function addStageAction(slug: string, pipelineId: string, _prev: unknown, formData: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await addStage(ctx, pipelineId, formToObject(formData) as { name: string });
    done(slug, "/pipeline");
  }, "Stage added.");
}

export async function updateStageAction(slug: string, stageId: string, _prev: unknown, formData: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await updateStage(ctx, stageId, formToObject(formData) as { name: string });
    done(slug, "/pipeline");
  }, "Stage saved.");
}

export async function moveStageAction(slug: string, stageId: string, direction: "up" | "down", _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await moveStage(ctx, stageId, direction);
    done(slug, "/pipeline");
  });
}

export async function deleteStageAction(slug: string, stageId: string, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await deleteStage(ctx, stageId);
    done(slug, "/pipeline");
  }, "Stage deleted.");
}

// ── Activity types (ACTIVITY-004) ─────────────────────────────────────────

export async function createActivityTypeAction(slug: string, _prev: unknown, formData: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await createActivityType(ctx, { label: String(formData.get("label") ?? "") });
    done(slug, "/activity-types");
  }, "Activity type added.");
}

export async function archiveActivityTypeAction(slug: string, id: string, archived: boolean): Promise<void> {
  const ctx = await requireWorkspace(slug);
  await setActivityTypeArchived(ctx, id, archived);
  done(slug, "/activity-types");
}

// ── Members ───────────────────────────────────────────────────────────────

export async function inviteMemberAction(slug: string, _prev: unknown, formData: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    const invitation = await inviteMember(ctx, formToObject(formData));
    done(slug, "/members");
    return invitation;
  }, "Invitation created. It expires in 48 hours.");
}

export async function revokeInvitationAction(slug: string, id: string): Promise<void> {
  const ctx = await requireWorkspace(slug);
  await revokeInvitation(ctx, id);
  done(slug, "/members");
}

export async function changeRoleAction(slug: string, memberId: string, _prev: unknown, formData: FormData): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await changeMemberRole(ctx, memberId, formToObject(formData));
    done(slug, "/members");
  }, "Role updated.");
}

export async function removeMemberAction(slug: string, memberId: string, _prev: unknown): Result {
  return runAction(async () => {
    const ctx = await requireWorkspace(slug);
    await removeMember(ctx, memberId);
    done(slug, "/members");
  }, "Member removed.");
}
