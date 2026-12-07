import { describe, expect, it } from "vitest";
import { dueBucket, zonedDateTimeToInstant } from "./due";

const open = (dueDate: string | null, dueAt: Date | null = null) => ({ status: "OPEN" as const, dueDate, dueAt });

describe("task due semantics (INV-23)", () => {
  // 2026-12-07 20:30 UTC = 2026-12-08 01:30 in Karachi (UTC+5)
  const now = new Date("2026-12-07T20:30:00Z");

  it("date-only tasks use the viewer's calendar day", () => {
    expect(dueBucket(open("2026-12-07"), { timeZone: "UTC", now })).toBe("today");
    expect(dueBucket(open("2026-12-07"), { timeZone: "Asia/Karachi", now })).toBe("overdue");
    expect(dueBucket(open("2026-12-08"), { timeZone: "Asia/Karachi", now })).toBe("today");
    expect(dueBucket(open("2026-12-09"), { timeZone: "UTC", now })).toBe("upcoming");
    expect(dueBucket(open(null), { timeZone: "UTC", now })).toBe("no_date");
  });

  it("timed tasks are overdue once the instant passes", () => {
    expect(dueBucket(open("2026-12-07", new Date("2026-12-07T20:00:00Z")), { timeZone: "UTC", now })).toBe("overdue");
    expect(dueBucket(open("2026-12-07", new Date("2026-12-07T23:00:00Z")), { timeZone: "UTC", now })).toBe("today");
    expect(dueBucket(open("2026-12-08", new Date("2026-12-08T09:00:00Z")), { timeZone: "UTC", now })).toBe("upcoming");
  });

  it("closed tasks are never overdue", () => {
    expect(dueBucket({ status: "COMPLETED", dueDate: "2020-01-01", dueAt: null }, { timeZone: "UTC", now })).toBe("closed");
  });

  it("converts local times to instants, including DST", () => {
    expect(zonedDateTimeToInstant("2026-12-08", "09:00", "Asia/Karachi").toISOString()).toBe("2026-12-08T04:00:00.000Z");
    expect(zonedDateTimeToInstant("2026-07-01", "09:00", "Europe/Berlin").toISOString()).toBe("2026-07-01T07:00:00.000Z");
    expect(zonedDateTimeToInstant("2026-01-15", "09:00", "America/New_York").toISOString()).toBe("2026-01-15T14:00:00.000Z");
  });
});
