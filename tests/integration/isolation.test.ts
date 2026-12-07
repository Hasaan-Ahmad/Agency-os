// Workspace isolation (Architecture §12.5) — release-blocking.
import { describe, expect, it } from "vitest";
import { createTestWorkspace, prisma } from "./helpers";
import { createCompany, createContact, getCompany, getContact, updateCompany } from "@/modules/crm/service";
import { createDeal, getDeal, getBoard, moveDeal } from "@/modules/deals/service";
import { createLead, getLead } from "@/modules/leads/service";
import { getTimeline, logActivity, listActivityTypes } from "@/modules/activities/service";
import { search } from "@/modules/search/service";
import { createAccount, getOverview } from "@/modules/analytics/service";
import { NotFoundError } from "@/platform/errors";

describe("workspace isolation", async () => {
  const a = await createTestWorkspace();
  const b = await createTestWorkspace();
  const companyA = await createCompany(a.ctx, { name: "Secret Corp", domain: "secret.example" });
  const contactA = await createContact(a.ctx, { firstName: "Hidden", lastName: "Person", email: "hidden@secret.example", companyId: companyA.id });
  const dealA = await createDeal(a.ctx, { title: "Secret retainer", valueAmount: "5000", companyId: companyA.id });
  const leadA = await createLead(a.ctx, { fullName: "Secret Lead" });
  const accountA = await createAccount(a.ctx, { name: "Secret site", platform: "WEBSITE" });

  it("cannot read another workspace's records (404 semantics)", async () => {
    await expect(getCompany(b.ctx, companyA.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getContact(b.ctx, contactA.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getDeal(b.ctx, dealA.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getLead(b.ctx, leadA.id)).rejects.toBeInstanceOf(NotFoundError);
    const board = await getBoard(b.ctx, undefined);
    expect(board.columns.flatMap((c) => c.deals)).toHaveLength(0);
  });

  it("search never returns another workspace's records", async () => {
    expect(await search(b.ctx, "Secret")).toHaveLength(0);
    expect((await search(a.ctx, "Secret")).length).toBeGreaterThanOrEqual(3);
  });

  it("cannot modify, move or link another workspace's records", async () => {
    await expect(updateCompany(b.ctx, companyA.id, 0, { name: "Hacked" })).rejects.toBeInstanceOf(NotFoundError);
    const boardB = await getBoard(b.ctx, undefined);
    await expect(moveDeal(b.ctx, { dealId: dealA.id, toStageId: boardB.columns[1]!.stage.id, expectedVersion: 0 })).rejects.toBeInstanceOf(NotFoundError);
    // A's deal cannot be moved into B's stage either.
    await expect(moveDeal(a.ctx, { dealId: dealA.id, toStageId: boardB.columns[1]!.stage.id, expectedVersion: 0 })).rejects.toBeInstanceOf(NotFoundError);
    await expect(createDeal(b.ctx, { title: "x", companyId: companyA.id })).rejects.toBeInstanceOf(NotFoundError);
    await expect(createContact(b.ctx, { firstName: "x", companyId: companyA.id })).rejects.toBeInstanceOf(NotFoundError);
    const [typeB] = (await listActivityTypes(b.ctx)).filter((t) => t.key === "call");
    await expect(
      logActivity(b.ctx, [{ kind: "deal", id: dealA.id }], { typeId: typeB!.id, subject: "Spy", occurredAt: "2026-12-01T10:00" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await getTimeline(b.ctx, { kind: "deal", id: dealA.id })).toHaveLength(0);
  });

  it("analytics ignores account ids from another workspace", async () => {
    const overview = await getOverview(b.ctx, { accountIds: [accountA.id], days: 30 });
    expect(overview.selected).toHaveLength(0);
  });

  it("the database rejects cross-workspace references directly (composite FKs)", async () => {
    const pipelineB = await prisma.pipeline.findFirstOrThrow({ where: { workspaceId: b.workspaceId }, include: { stages: true } });
    await expect(
      prisma.deal.create({
        data: {
          workspaceId: b.workspaceId,
          pipelineId: pipelineB.id,
          stageId: pipelineB.stages[0]!.id,
          title: "x",
          currency: "USD",
          boardRank: "U",
          companyId: companyA.id,
          createdById: b.ctx.userId,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.contact.create({ data: { workspaceId: b.workspaceId, firstName: "x", companyId: companyA.id } }),
    ).rejects.toThrow();
    // Stage from another pipeline (INV-02).
    const pipelineA = await prisma.pipeline.findFirstOrThrow({ where: { workspaceId: a.workspaceId }, include: { stages: true } });
    await expect(
      prisma.deal.update({ where: { id: dealA.id }, data: { stageId: pipelineB.stages[0]!.id } }),
    ).rejects.toThrow();
    expect(pipelineA.stages.length).toBe(6);
  });
});
