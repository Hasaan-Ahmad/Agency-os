// Deal lifecycle (Architecture §13.2, INV-03). Pure.
import type { Permission } from "@/platform/authz/permissions";

export type StageKind = "OPEN" | "WON" | "LOST";
export type DealStatus = StageKind;

export type DealState = {
  status: DealStatus;
  wonAt: Date | null;
  lostAt: Date | null;
  lostReason: string | null;
};

export type TransitionResult =
  | { ok: true; state: DealState; isReopen: boolean; statusChanged: boolean }
  | { ok: false; code: "LOST_REASON_REQUIRED"; message: string };

/** New status fields when a deal moves into a stage of `toKind`. */
export function transition(current: DealState, toKind: StageKind, opts: { lostReason?: string | null; now: Date }): TransitionResult {
  const statusChanged = current.status !== toKind;
  const isReopen = current.status !== "OPEN" && toKind === "OPEN";
  if (toKind === "WON") {
    return {
      ok: true,
      isReopen,
      statusChanged,
      state: { status: "WON", wonAt: current.status === "WON" ? current.wonAt : opts.now, lostAt: null, lostReason: null },
    };
  }
  if (toKind === "LOST") {
    const reason = opts.lostReason?.trim() || (current.status === "LOST" ? current.lostReason : null);
    if (!reason) return { ok: false, code: "LOST_REASON_REQUIRED", message: "Give a reason for losing this deal." };
    return {
      ok: true,
      isReopen,
      statusChanged,
      state: { status: "LOST", wonAt: null, lostAt: current.status === "LOST" ? current.lostAt : opts.now, lostReason: reason.slice(0, 500) },
    };
  }
  return { ok: true, isReopen, statusChanged, state: { status: "OPEN", wonAt: null, lostAt: null, lostReason: null } };
}

/** Admins reopen any deal; members only deals assigned to them (Architecture §21.3). */
export function canReopenDeal(params: { permissions: ReadonlySet<Permission>; userId: string; dealOwnerUserId: string | null }): boolean {
  if (params.permissions.has("deals.reopen")) return true;
  return params.permissions.has("deals.move") && params.dealOwnerUserId === params.userId;
}
