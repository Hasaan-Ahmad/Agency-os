import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { listTasks, type TaskView } from "@/modules/tasks/service";
import { memberOptions } from "@/modules/members/service";
import { formatDate, personName } from "@/components/display";
import { QuickTaskForm, TaskCheckbox } from "@/components/activity-forms";
import { ActionButton } from "@/components/action-button";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/primitives";
import { createTaskAction, deleteTaskAction, setTaskStatusAction } from "../_actions/crm";

export const dynamic = "force-dynamic";

const SECTIONS = [
  ["overdue", "Overdue", "danger"],
  ["today", "Today", "warning"],
  ["upcoming", "Upcoming", "neutral"],
  ["no_date", "No due date", "neutral"],
] as const;

function related(slug: string, t: TaskView) {
  if (t.deal) return { href: `/w/${slug}/deals/${t.deal.id}`, label: t.deal.title };
  if (t.company) return { href: `/w/${slug}/companies/${t.company.id}`, label: t.company.name };
  if (t.contact) return { href: `/w/${slug}/contacts/${t.contact.id}`, label: personName(t.contact) };
  if (t.lead) return { href: `/w/${slug}/leads/${t.lead.id}`, label: t.lead.fullName };
  if (t.client) return { href: `/w/${slug}/clients/${t.client.id}`, label: t.client.company?.name ?? personName(t.client.contact) };
  return null;
}

export default async function TasksPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ scope?: string; done?: string }> }) {
  const { slug } = await params;
  const { scope, done } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const [{ tasks, today }, members] = await Promise.all([
    listTasks(ctx, { scope: scope === "all" ? "all" : "mine", status: done === "1" ? "COMPLETED" : "OPEN" }),
    memberOptions(ctx),
  ]);
  const canManage = ctx.permissions.has("tasks.manage");
  const names = new Map(members.map((m) => [m.value, m.label]));
  const tab = (label: string, href: string, active: boolean) => (
    <Link href={href} aria-current={active ? "page" : undefined} className={`rounded-full border px-3 py-1 text-xs ${active ? "border-accent bg-accent-soft text-accent" : "border-line text-muted"}`}>
      {label}
    </Link>
  );
  const row = (t: TaskView) => {
    const rel = related(slug, t);
    return (
      <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
        {canManage ? (
          <TaskCheckbox done={t.status === "COMPLETED"} toggle={setTaskStatusAction.bind(null, slug, t.id, t.status === "COMPLETED" ? "OPEN" : "COMPLETED")} label={t.title} />
        ) : null}
        <span className={`min-w-40 flex-1 ${t.status === "COMPLETED" ? "text-muted line-through" : ""}`}>
          {t.title}
          {t.priority === "HIGH" || t.priority === "URGENT" ? (
            <Badge tone="danger" className="ml-2">
              {t.priority.toLowerCase()}
            </Badge>
          ) : null}
        </span>
        {rel ? (
          <Link href={rel.href} className="text-xs text-muted hover:underline">
            {rel.label}
          </Link>
        ) : null}
        {scope === "all" ? <span className="text-xs text-faint">{names.get(t.assigneeUserId ?? "") ?? "Unassigned"}</span> : null}
        <span className="tabular w-24 text-right text-xs text-muted">{formatDate(t.dueDate)}</span>
        {canManage ? (
          <ActionButton
            variant="ghost"
            size="sm"
            confirmText="Confirm"
            action={deleteTaskAction.bind(null, slug, t.id)}
          >
            Delete
          </ActionButton>
        ) : null}
      </li>
    );
  };
  return (
    <>
      <PageHeader title="Tasks" description={`Follow-ups due in your workspace time zone (${ctx.settings.timezone}). Today is ${formatDate(today)}.`} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {tab("My tasks", `/w/${slug}/tasks${done === "1" ? "?done=1" : ""}`, scope !== "all")}
        {tab("Everyone", `/w/${slug}/tasks?scope=all${done === "1" ? "&done=1" : ""}`, scope === "all")}
        <span className="mx-1 border-l border-line" />
        {tab("Open", `/w/${slug}/tasks${scope === "all" ? "?scope=all" : ""}`, done !== "1")}
        {tab("Completed", `/w/${slug}/tasks?done=1${scope === "all" ? "&scope=all" : ""}`, done === "1")}
      </div>
      {canManage ? (
        <Card className="mb-6 p-5">
          <QuickTaskForm action={createTaskAction.bind(null, slug, null)} members={members} defaultAssignee={ctx.userId} />
        </Card>
      ) : null}
      {tasks.length === 0 ? (
        <Card>
          <EmptyState title={done === "1" ? "No completed tasks" : "Nothing to do"} description="Tasks also come from the next action when you log an activity." />
        </Card>
      ) : done === "1" ? (
        <Card>
          <ul className="divide-y divide-line">{tasks.map(row)}</ul>
        </Card>
      ) : (
        <div className="space-y-6">
          {SECTIONS.map(([bucket, label]) => {
            const items = tasks.filter((t) => t.bucket === bucket);
            if (items.length === 0) return null;
            return (
              <Card key={bucket}>
                <CardHeader title={`${label} (${items.length})`} />
                <ul className="divide-y divide-line">{items.map(row)}</ul>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
