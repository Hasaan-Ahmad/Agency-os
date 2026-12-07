import { describe, expect, it } from "vitest";
import { permissionsFor } from "@/platform/authz/permissions";
import { canReopenDeal, transition, type DealState } from "./lifecycle";

const now = new Date("2026-12-07T10:00:00Z");
const earlier = new Date("2026-11-01T10:00:00Z");
const open: DealState = { status: "OPEN", wonAt: null, lostAt: null, lostReason: null };

describe("deal lifecycle (INV-03)", () => {
  it("moving to won sets wonAt and clears lost fields", () => {
    const r = transition({ status: "LOST", wonAt: null, lostAt: earlier, lostReason: "Budget" }, "WON", { now });
    expect(r).toMatchObject({ ok: true, state: { status: "WON", wonAt: now, lostAt: null, lostReason: null } });
  });

  it("lost requires a reason", () => {
    expect(transition(open, "LOST", { now })).toMatchObject({ ok: false, code: "LOST_REASON_REQUIRED" });
    expect(transition(open, "LOST", { now, lostReason: "  " })).toMatchObject({ ok: false });
    expect(transition(open, "LOST", { now, lostReason: "Went with a competitor" })).toMatchObject({
      ok: true,
      state: { status: "LOST", lostAt: now, lostReason: "Went with a competitor" },
    });
  });

  it("reopening clears won and lost fields", () => {
    const r = transition({ status: "WON", wonAt: earlier, lostAt: null, lostReason: null }, "OPEN", { now });
    expect(r).toMatchObject({ ok: true, isReopen: true, state: open });
  });

  it("moving between open stages is not a status change", () => {
    expect(transition(open, "OPEN", { now })).toMatchObject({ ok: true, isReopen: false, statusChanged: false });
  });

  it("re-entering won keeps the original won time", () => {
    const r = transition({ status: "WON", wonAt: earlier, lostAt: null, lostReason: null }, "WON", { now });
    expect(r).toMatchObject({ ok: true, state: { wonAt: earlier } });
  });

  it("members may reopen only their own deals", () => {
    const member = permissionsFor("member");
    expect(canReopenDeal({ permissions: member, userId: "u1", dealOwnerUserId: "u1" })).toBe(true);
    expect(canReopenDeal({ permissions: member, userId: "u1", dealOwnerUserId: "u2" })).toBe(false);
    expect(canReopenDeal({ permissions: permissionsFor("admin"), userId: "u1", dealOwnerUserId: null })).toBe(true);
    expect(canReopenDeal({ permissions: permissionsFor("viewer"), userId: "u1", dealOwnerUserId: "u1" })).toBe(false);
  });
});
