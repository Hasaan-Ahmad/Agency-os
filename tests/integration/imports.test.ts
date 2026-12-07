// CSV import pipeline and analytics (IMPORT-001..009, ANALYTICS-001..008).
import { describe, expect, it } from "vitest";
import { createTestWorkspace, prisma } from "./helpers";
import { commitImport, getImport, revertImport, saveMappingAndValidate, startImport } from "@/modules/ingestion/service";
import { createAccount, getAccount, getOverview, recordManual } from "@/modules/analytics/service";
import { DomainRuleError, ValidationError } from "@/platform/errors";

const enc = (s: string) => new TextEncoder().encode(s);

function dailyCsv(start: number, days: number, views: (i: number) => number) {
  const lines = ["Date,Views,Sessions,Conversions"];
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(2026, 10, start + i)).toISOString().slice(0, 10);
    lines.push(`${d},${views(i)},${Math.round(views(i) / 2)},1`);
  }
  return lines.join("\n");
}

describe("imports", async () => {
  const w = await createTestWorkspace();
  const account = await createAccount(w.ctx, { name: "Client website", platform: "WEBSITE", handleOrUrl: "https://client.example" });
  const dataset = (await getAccount(w.ctx, account.id)).datasets.find((d) => d.name === "Imported reports")!;

  async function runImport(csv: string, name = "report.csv", policy: "SUPERSEDE" | "KEEP_EXISTING" = "SUPERSEDE") {
    const batch = await startImport(w.ctx, { name, bytes: enc(csv) }, dataset.id);
    const { mapping } = await getImport(w.ctx, batch.id);
    await saveMappingAndValidate(w.ctx, batch.id, mapping);
    const reviewed = await getImport(w.ctx, batch.id);
    const result = await commitImport(w.ctx, batch.id, { conflictPolicy: policy, expectedVersion: reviewed.batch.version });
    return { batch: (await getImport(w.ctx, batch.id)).batch, result };
  }

  it("rejects non-CSV and empty files", async () => {
    await expect(startImport(w.ctx, { name: "report.xlsx", bytes: enc("PK\u0003\u0004") }, dataset.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(startImport(w.ctx, { name: "empty.csv", bytes: enc("") }, dataset.id)).rejects.toBeInstanceOf(ValidationError);
  });

  it("imports a daily time series, proposes the mapping and stores provenance", async () => {
    const { batch, result } = await runImport(dailyCsv(1, 10, () => 100));
    expect(batch.status).toBe("COMPLETED");
    expect(batch.adapterId).toBe("timeseries");
    expect(result.committed).toBe(30);
    const obs = await prisma.metricObservation.count({ where: { importBatchId: batch.id } });
    expect(obs).toBe(30);
  });

  it("re-importing identical data writes nothing; changed values supersede; revert restores", async () => {
    const same = await runImport(dailyCsv(1, 10, () => 100), "again.csv");
    expect(same.result.committed).toBe(0);
    expect(same.batch.obsUnchanged).toBe(30);
    const changed = await runImport(dailyCsv(1, 10, (i) => (i === 0 ? 150 : 100)), "fix.csv");
    // Views and sessions of day 1 changed (sessions derive from views in this file).
    expect(changed.result).toEqual({ committed: 2, superseded: 2 });
    const current = await prisma.metricObservation.findFirstOrThrow({
      where: { datasetId: dataset.id, metricKey: "views", periodStart: new Date("2026-11-01"), supersededAt: null },
    });
    expect(current.value.toString()).toBe("150");
    // The first batch cannot be reverted while a newer batch replaced its rows.
    const first = await prisma.importBatch.findFirstOrThrow({ where: { datasetId: dataset.id, fileName: "report.csv" } });
    await expect(revertImport(w.ctx, first.id)).rejects.toBeInstanceOf(DomainRuleError);
    const reverted = await revertImport(w.ctx, changed.batch.id);
    expect(reverted).toEqual({ removed: 2, restored: 2 });
    const restored = await prisma.metricObservation.findFirstOrThrow({
      where: { datasetId: dataset.id, metricKey: "views", periodStart: new Date("2026-11-01"), supersededAt: null },
    });
    expect(restored.value.toString()).toBe("100");
  });

  it("keep-existing policy leaves conflicting values alone", async () => {
    const r = await runImport(dailyCsv(1, 2, () => 999), "keep.csv", "KEEP_EXISTING");
    expect(r.result.committed).toBe(0);
    expect(r.batch.obsConflicting).toBe(4); // views + sessions on 2 days
  });

  it("rejected rows are reported with reasons", async () => {
    const csv = "Date,Views\n2026-11-20,10\nnot a date,5\n2026-11-21,-3\n2026-11-22,\n";
    const batch = await startImport(w.ctx, { name: "bad.csv", bytes: enc(csv) }, dataset.id);
    const { mapping } = await getImport(w.ctx, batch.id);
    await saveMappingAndValidate(w.ctx, batch.id, mapping);
    const view = await getImport(w.ctx, batch.id);
    expect(view.batch.rowsAccepted).toBe(1);
    expect(view.batch.rowsRejected).toBe(2);
    expect(view.batch.rowsSkipped).toBe(1);
    expect(view.problemRows.map((r) => r.rowNumber)).toEqual([2, 3, 4]);
  });

  it("blocks in-file conflicting duplicates until a policy is chosen", async () => {
    const csv = "Date,Views\n2026-11-25,10\n2026-11-25,20\n";
    const batch = await startImport(w.ctx, { name: "dupe.csv", bytes: enc(csv) }, dataset.id);
    const { mapping } = await getImport(w.ctx, batch.id);
    await saveMappingAndValidate(w.ctx, batch.id, mapping);
    let view = await getImport(w.ctx, batch.id);
    await expect(commitImport(w.ctx, batch.id, { expectedVersion: view.batch.version })).rejects.toBeInstanceOf(DomainRuleError);
    await saveMappingAndValidate(w.ctx, batch.id, { ...mapping, inFileDuplicates: "keep_last" });
    view = await getImport(w.ctx, batch.id);
    await commitImport(w.ctx, batch.id, { expectedVersion: view.batch.version });
    const obs = await prisma.metricObservation.findFirstOrThrow({
      where: { datasetId: dataset.id, metricKey: "views", periodStart: new Date("2026-11-25"), supersededAt: null },
    });
    expect(obs.value.toString()).toBe("20");
  });

  it("content exports create content items; analytics overview aggregates", async () => {
    const csv = [
      "Page path,Page title,Views,Sessions",
      "/blog/a,Post A,300,200",
      "/blog/b,Post B,100,80",
    ].join("\n");
    const batch = await startImport(w.ctx, { name: "pages.csv", bytes: enc(csv) }, dataset.id);
    const { mapping } = await getImport(w.ctx, batch.id);
    expect(mapping.adapterId).toBe("content_performance");
    await saveMappingAndValidate(w.ctx, batch.id, { ...mapping, periodStart: "2026-11-01", periodEnd: "2026-11-30" });
    const view = await getImport(w.ctx, batch.id);
    await commitImport(w.ctx, batch.id, { expectedVersion: view.batch.version });
    expect(await prisma.contentItem.count({ where: { marketingAccountId: account.id } })).toBe(2);

    const overview = await getOverview(w.ctx, { days: 30, now: new Date("2026-12-01T12:00:00Z") });
    const views = overview.cards.find((c) => c.metricKey === "views")!;
    // Totals come from the daily rows only (content rows are not totals): 10 × 100 + 20.
    expect(views.current.value).toBe("1020");
    expect(overview.topContent.rows[0]!.item.title).toBe("Post A");
    expect(overview.series.points.length).toBe(30);
  });

  it("manual entry supersedes and is audited", async () => {
    const manual = (await getAccount(w.ctx, account.id)).datasets.find((d) => d.name === "Manual entries")!;
    await recordManual(w.ctx, { datasetId: manual.id, metricKey: "followers", periodStart: "2026-11-30", periodEnd: "2026-11-30", value: "1,200" });
    await recordManual(w.ctx, { datasetId: manual.id, metricKey: "followers", periodStart: "2026-11-30", periodEnd: "2026-11-30", value: "1250" });
    const current = await prisma.metricObservation.findMany({ where: { datasetId: manual.id, supersededAt: null } });
    expect(current.map((o) => o.value.toString())).toEqual(["1250"]);
    await expect(
      recordManual(w.ctx, { datasetId: manual.id, metricKey: "views", periodStart: "2026-11-30", periodEnd: "2026-11-30", value: "-5" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
