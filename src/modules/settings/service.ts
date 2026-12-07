// Workspace settings (WORKSPACE-007).
import { z } from "zod";
import { prisma } from "@/platform/db";
import { recordAudit } from "@/platform/audit";
import { currencyCode, parseInput, requiredText } from "@/platform/validation";
import { isValidTimeZone } from "@/shared/dates";
import { actorOf, authorize, type WorkspaceContext } from "@/modules/workspace/context";

const settingsInput = z.object({
  name: requiredText(100, "Name"),
  timezone: z.string().refine(isValidTimeZone, { error: "Unknown time zone" }),
  defaultCurrency: currencyCode,
  locale: z.string().trim().min(2).max(20),
});

export async function getWorkspaceSettings(ctx: WorkspaceContext) {
  authorize(ctx, "workspace.read");
  const settings = await prisma.workspaceSettings.findUniqueOrThrow({ where: { workspaceId: ctx.workspaceId } });
  return { ...settings, name: ctx.name, slug: ctx.slug };
}

export async function updateWorkspaceSettings(ctx: WorkspaceContext, raw: unknown) {
  authorize(ctx, "workspace.settings.update");
  const input = parseInput(settingsInput, raw);
  await prisma.$transaction(async (tx) => {
    const before = await tx.workspaceSettings.findUniqueOrThrow({ where: { workspaceId: ctx.workspaceId } });
    await tx.organization.update({ where: { id: ctx.workspaceId }, data: { name: input.name } });
    await tx.workspaceSettings.update({
      where: { workspaceId: ctx.workspaceId },
      data: { timezone: input.timezone, defaultCurrency: input.defaultCurrency, locale: input.locale, version: { increment: 1 } },
    });
    await recordAudit(tx, {
      workspaceId: ctx.workspaceId,
      actor: actorOf(ctx),
      action: "workspace.settings_updated",
      entityType: "workspace",
      entityId: ctx.workspaceId,
      summary: "Workspace settings updated",
      changes: { timezone: [before.timezone, input.timezone], defaultCurrency: [before.defaultCurrency, input.defaultCurrency] },
    });
  });
}
