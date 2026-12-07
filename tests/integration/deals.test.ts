// Pipeline, deal board and lifecycle (DEAL-001..007, INV-02..INV-06, DASH-001).
import { describe, expect, it } from "vitest";
import { createTestWorkspace, prisma } from "./helpers";
import {
  addStage,
  createDeal,
  deleteStage,
  getBoard,
  getCrmMetrics,
  getDeal,
  moveDeal,
  moveStage,
  setDealArchived,
  updateDeal,
} from "@/modules/deals/service";
import { createLead } from "@/modules/leads/service";
import { getTimeline } from "@/modules/activities/service";
import { AuthorizationError, ConflictError, DomainRuleError } from "@/platform/errors";

describe("deals", async () => {
  const w = await createTestWorkspace();
  const board = await getBoard(w.ctx, undefined);
  const stage = (name: string) => board.columns.find((c) => c.stage.name === name)!.stage;

  it("creates a deal in the first open stage with history", async () => {
    const deal = await createDeal(w.ctx, { title: "Website redesign", valueAmount: "12000" });
    const full = await getDeal(w.ctx, deal.id);
    expect(full.stage.name).toBe("New Lead");
    expect(full.history).toHaveLength(1);
    expect(full.history[0]!.source).toBe("CREATE");
  });

  it("orders cards by rank and keeps it on reorder within a column", async () => {
    const d1 = await createDeal(w.ctx, { title: "A" });
    const d2 = await createDeal(w.ctx, { title: "B" });
    const d3 = await createDeal(w.ctx, { title: "C" });
    // Move C between A and B.
    await moveDeal(w.ctx, { dealId: d3.id, toStageId: stage("New Lead").id, previousDealId: d1.id, nextDealId: d2.id, expectedVersion: 0 });
    const col = (await getBoard(w.ctx, undefined)).columns.find((c) => c.stage.name === "New Lead")!;
    const titles = col.deals.map((d) => d.title).filter((t) => ["A", "B", "C"].includes(t));
    expect(titles).toEqual(["A", "C", "B"]);
    // Same-column move writes no history row.
    expect((await getDeal(w.ctx, d3.id)).history).toHaveLength(1);
  });

  it("moves across stages, writing one history row and a system activity", async () => {
    const deal = await createDeal(w.ctx, { title: "Move me", valueAmount: "100" });
    const moved = await moveDeal(w.ctx, { dealId: deal.id, toStageId: stage("Proposal").id, expectedVersion: 0 });
    expect(moved.version).toBe(1);
    const full = await getDeal(w.ctx, deal.id);
    expect(full.history).toHaveLength(2);
    expect(full.history[0]!.toStageId).toBe(stage("Proposal").id);
    const timeline = await getTimeline(w.ctx, { kind: "deal", id: deal.id });
    expect(timeline[0]!.subject).toContain("Proposal");
    expect(timeline[0]!.source).toBe("SYSTEM");
  });

  it("rejects stale versions (optimistic concurrency)", async () => {
    const deal = await createDeal(w.ctx, { title: "Stale" });
    await moveDeal(w.ctx, { dealId: deal.id, toStageId: stage("Qualified").id, expectedVersion: 0 });
    await expect(moveDeal(w.ctx, { dealId: deal.id, toStageId: stage("Proposal").id, expectedVersion: 0 })).rejects.toBeInstanceOf(ConflictError);
  });

  it("requires a lost reason, sets won/lost timestamps, and reopens", async () => {
    const deal = await createDeal(w.ctx, { title: "Close me", valueAmount: "500" });
    await expect(moveDeal(w.ctx, { dealId: deal.id, toStageId: stage("Lost").id, expectedVersion: 0 })).rejects.toBeInstanceOf(DomainRuleError);
    const lost = await moveDeal(w.ctx, { dealId: deal.id, toStageId: stage("Lost").id, expectedVersion: 0, lostReason: "Budget" });
    expect(lost.status).toBe("LOST");
    let full = await getDeal(w.ctx, deal.id);
    expect(full.lostAt).not.toBeNull();
    expect(full.lostReason).toBe("Budget");
    const won = await moveDeal(w.ctx, { dealId: deal.id, toStageId: stage("Won").id, expectedVersion: lost.version });
    expect(won.status).toBe("WON");
    full = await getDeal(w.ctx, deal.id);
    expect(full.lostAt).toBeNull();
    expect(full.wonAt).not.toBeNull();
    const reopened = await moveDeal(w.ctx, { dealId: deal.id, toStageId: stage("Negotiation").id, expectedVersion: won.version });
    expect(reopened.status).toBe("OPEN");
    full = await getDeal(w.ctx, deal.id);
    expect(full.wonAt).toBeNull();
    expect(full.history.map((h) => h.source)).toContain("REOPEN");
  });

  it("only admins or the owner can reopen", async () => {
    const member = await createTestWorkspace({ role: "member" });
    const b = await getBoard(member.ownerCtx, undefined);
    const won = b.columns.find((c) => c.stage.kind === "WON")!.stage;
    const open = b.columns.find((c) => c.stage.kind === "OPEN")!.stage;
    const deal = await createDeal(member.ownerCtx, { title: "Owner's deal" });
    const r = await moveDeal(member.ownerCtx, { dealId: deal.id, toStageId: won.id, expectedVersion: 0 });
    await expect(moveDeal(member.ctx, { dealId: deal.id, toStageId: open.id, expectedVersion: r.version })).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("the database enforces status = stage kind", async () => {
    const deal = await createDeal(w.ctx, { title: "Direct" });
    await expect(prisma.deal.update({ where: { id: deal.id }, data: { stageId: stage("Won").id } })).rejects.toThrow();
  });

  it("stage history is append-only", async () => {
    const deal = await createDeal(w.ctx, { title: "History" });
    const row = await prisma.dealStageHistory.findFirstOrThrow({ where: { dealId: deal.id } });
    await expect(prisma.dealStageHistory.update({ where: { id: row.id }, data: { currency: "EUR" } })).rejects.toThrow();
  });

  it("edits with version check and archives", async () => {
    const deal = await createDeal(w.ctx, { title: "Edit me" });
    await updateDeal(w.ctx, deal.id, 0, { title: "Edited", valueAmount: "10" });
    await expect(updateDeal(w.ctx, deal.id, 0, { title: "Again" })).rejects.toBeInstanceOf(ConflictError);
    await setDealArchived(w.ctx, deal.id, true);
    const col = (await getBoard(w.ctx, undefined)).columns.flatMap((c) => c.deals);
    expect(col.find((d) => d.id === deal.id)).toBeUndefined();
  });

  it("pipeline stages: add, reorder, delete only when empty (INV-05)", async () => {
    const w2 = await createTestWorkspace();
    const b = await getBoard(w2.ctx, undefined);
    await addStage(w2.ctx, b.pipeline.id, { name: "Discovery", probabilityPercent: "15" });
    let stages = (await getBoard(w2.ctx, undefined)).columns.map((c) => c.stage);
    expect(stages.map((s) => s.name)).toEqual(["New Lead", "Qualified", "Proposal", "Negotiation", "Discovery", "Won", "Lost"]);
    const discovery = stages.find((s) => s.name === "Discovery")!;
    await moveStage(w2.ctx, discovery.id, "up");
    stages = (await getBoard(w2.ctx, undefined)).columns.map((c) => c.stage);
    expect(stages[3]!.name).toBe("Discovery");
    const deal = await createDeal(w2.ctx, { title: "Blocker", stageId: discovery.id });
    await expect(deleteStage(w2.ctx, discovery.id)).rejects.toBeInstanceOf(DomainRuleError);
    await moveDeal(w2.ctx, { dealId: deal.id, toStageId: stages[0]!.id, expectedVersion: 0 });
    await deleteStage(w2.ctx, discovery.id);
    await expect(deleteStage(w2.ctx, stages.find((s) => s.kind === "WON")!.id)).rejects.toBeInstanceOf(DomainRuleError);
  });

  it("dashboard metrics follow the documented definitions (§13.3)", async () => {
    const w3 = await createTestWorkspace();
    const b = await getBoard(w3.ctx, undefined);
    const won = b.columns.find((c) => c.stage.kind === "WON")!.stage;
    await createDeal(w3.ctx, { title: "Open USD", valueAmount: "1000" });
    await createDeal(w3.ctx, { title: "Open EUR", valueAmount: "200", currency: "EUR" });
    await createDeal(w3.ctx, { title: "No value" });
    const toWin = await createDeal(w3.ctx, { title: "Won one", valueAmount: "300" });
    await moveDeal(w3.ctx, { dealId: toWin.id, toStageId: won.id, expectedVersion: 0 });
    const archived = await createDeal(w3.ctx, { title: "Archived", valueAmount: "999" });
    await setDealArchived(w3.ctx, archived.id, true);
    await createLead(w3.ctx, { fullName: "L1" });
    await createLead(w3.ctx, { fullName: "L2" });
    const m = await getCrmMetrics(w3.ctx, { from: new Date(Date.now() - 86_400_000), toExclusive: new Date(Date.now() + 86_400_000) });
    expect(m.leads.total).toBe(2);
    expect(m.openDeals).toEqual({ count: 3, withoutValue: 1 });
    expect(m.pipelineValue).toEqual([
      { currency: "EUR", amount: "200" },
      { currency: "USD", amount: "1000" },
    ]);
    expect(m.won).toEqual({ count: 1, value: [{ currency: "USD", amount: "300" }] });
  });
});
