// Task due semantics (INV-23). Pure.
import { todayInTimeZone } from "@/shared/dates";

export type DueBucket = "overdue" | "today" | "upcoming" | "no_date" | "closed";

export type TaskDue = {
  status: "OPEN" | "COMPLETED" | "CANCELLED";
  /** Floating calendar date "YYYY-MM-DD" (date-only tasks) or the display date of dueAt. */
  dueDate: string | null;
  /** Instant, set only for timed tasks. */
  dueAt: Date | null;
};

/**
 * Date-only tasks: due today when dueDate = today in the viewer's time zone,
 * overdue when dueDate < today. Timed tasks: overdue when dueAt < now.
 */
export function dueBucket(task: TaskDue, viewer: { timeZone: string; now: Date }): DueBucket {
  if (task.status !== "OPEN") return "closed";
  const today = todayInTimeZone(viewer.timeZone, viewer.now);
  if (task.dueAt) {
    if (task.dueAt.getTime() < viewer.now.getTime()) return "overdue";
    return todayInTimeZone(viewer.timeZone, task.dueAt) === today ? "today" : "upcoming";
  }
  if (!task.dueDate) return "no_date";
  if (task.dueDate < today) return "overdue";
  return task.dueDate === today ? "today" : "upcoming";
}

/**
 * Convert a local date + time typed in `timeZone` into an instant.
 * Resolves the zone offset iteratively so DST transitions are handled.
 */
export function zonedDateTimeToInstant(date: string, time: string, timeZone: string): Date {
  const [h = 0, m = 0] = time.split(":").map(Number);
  const asUtc = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), h, m);
  let guess = asUtc;
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).formatToParts(new Date(guess));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
    guess += asUtc - shown;
  }
  return new Date(guess);
}
