// Record timeline and task panel (server components).
import { getTimeline, listActivityTypes, type EntityRef } from "@/modules/activities/service";
import { listTasks } from "@/modules/tasks/service";
import { memberOptions } from "@/modules/members/service";
import { can, type WorkspaceContext } from "@/modules/workspace/context";
import {
  createTaskAction,
  deleteActivityAction,
  editActivityAction,
  logActivityAction,
  setTaskStatusAction,
} from "@/app/(app)/w/[slug]/_actions/crm";
import { Badge, Card, CardHeader, EmptyState } from "./ui/primitives";
import { ActionButton } from "./action-button";
import { EditActivityForm, LogActivityForm, QuickTaskForm, TaskCheckbox } from "./activity-forms";
import { formatDate, formatDateTime } from "./display";

function localNow(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export async function Timeline({ ctx, entity }: { ctx: WorkspaceContext; entity: EntityRef }) {
  const [activities, types] = await Promise.all([getTimeline(ctx, entity), listActivityTypes(ctx)]);
  const canLog = can(ctx, "activities.log");
  const canEditAny = can(ctx, "activities.edit_any");
  return (
    <Card>
      <CardHeader title="Activity" description="Calls, emails, meetings and notes, newest first." />
      {canLog ? (
        <div className="border-b border-line p-5">
          <LogActivityForm
            action={logActivityAction.bind(null, ctx.slug, entity)}
            types={types.filter((t) => t.key !== "system").map((t) => ({ value: t.id, label: t.label }))}
            nowLocal={localNow(ctx.settings.timezone)}
          />
        </div>
      ) : null}
      {activities.length === 0 ? (
        <EmptyState title="No activity yet" description="Log the first call, email or meeting." />
      ) : (
        <ol className="divide-y divide-line">
          {activities.map((a) => {
            const editable = a.source === "USER" && (canEditAny || (canLog && a.createdById === ctx.userId));
            return (
              <li key={a.id} className="px-5 py-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge tone={a.source === "SYSTEM" ? "neutral" : "accent"}>{a.type.label}</Badge>
                  <span className="font-medium">{a.subject}</span>
                  <span className="ml-auto text-xs text-faint">
                    {formatDateTime(a.occurredAt, ctx.settings.timezone)}
                    {a.durationMinutes ? ` · ${a.durationMinutes} min` : ""}
                    {a.editedAt ? " · edited" : ""}
                  </span>
                </div>
                {a.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{a.description}</p> : null}
                {a.nextActionText ? (
                  <p className="mt-1 text-xs text-muted">
                    Next: {a.nextActionText}
                    {a.nextActionDue ? ` (due ${formatDate(a.nextActionDue)})` : ""}
                  </p>
                ) : null}
                {editable ? (
                  <div className="mt-1 flex flex-wrap items-start gap-2">
                    <EditActivityForm action={editActivityAction.bind(null, ctx.slug, a.id, entity)} subject={a.subject} description={a.description} />
                    <ActionButton variant="ghost" size="sm" action={deleteActivityAction.bind(null, ctx.slug, a.id, entity)} confirmText="Confirm delete">
                      Delete
                    </ActionButton>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

const BUCKET_TONE = { overdue: "danger", today: "warning", upcoming: "neutral", no_date: "neutral", closed: "neutral" } as const;
const BUCKET_LABEL = { overdue: "Overdue", today: "Today", upcoming: "Upcoming", no_date: "No date", closed: "Done" } as const;

export async function TaskPanel({ ctx, entity }: { ctx: WorkspaceContext; entity: EntityRef }) {
  const [{ tasks }, members] = await Promise.all([listTasks(ctx, { related: entity }), memberOptions(ctx)]);
  const canManage = can(ctx, "tasks.manage");
  return (
    <Card>
      <CardHeader title="Open tasks" />
      {canManage ? (
        <div className="border-b border-line p-5">
          <QuickTaskForm action={createTaskAction.bind(null, ctx.slug, entity)} members={members} defaultAssignee={ctx.userId} />
        </div>
      ) : null}
      {tasks.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">No open tasks.</p>
      ) : (
        <ul className="divide-y divide-line">
          {tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
              {canManage ? <TaskCheckbox done={false} toggle={setTaskStatusAction.bind(null, ctx.slug, t.id, "COMPLETED")} label={t.title} /> : null}
              <span className="flex-1">{t.title}</span>
              <Badge tone={BUCKET_TONE[t.bucket]}>{t.dueDate ? `${BUCKET_LABEL[t.bucket]} · ${formatDate(t.dueDate)}` : BUCKET_LABEL[t.bucket]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
