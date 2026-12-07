import { requireWorkspace } from "@/platform/auth/session";
import { listActivityTypes } from "@/modules/activities/service";
import { ActionForm, SubmitButton, TextField } from "@/components/form";
import { Badge, Button, Card, CardHeader } from "@/components/ui/primitives";
import { archiveActivityTypeAction, createActivityTypeAction } from "../../_actions/settings";

export const dynamic = "force-dynamic";

export default async function ActivityTypesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireWorkspace(slug);
  const types = await listActivityTypes(ctx, { includeArchived: true });
  const canEdit = ctx.permissions.has("activity_types.configure");
  return (
    <Card className="max-w-2xl">
      <CardHeader title="Activity types" description="Built-in types cannot be removed. Archived custom types stay on past activities." />
      <ul className="divide-y divide-line">
        {types.map((t) => (
          <li key={t.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <span className={`flex-1 ${t.archivedAt ? "text-muted line-through" : ""}`}>{t.label}</span>
            {t.isSystem ? <Badge>Built-in</Badge> : null}
            {!t.isSystem && canEdit ? (
              <form action={archiveActivityTypeAction.bind(null, slug, t.id, !t.archivedAt)}>
                <Button type="submit" variant="ghost" size="sm">
                  {t.archivedAt ? "Restore" : "Archive"}
                </Button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      {canEdit ? (
        <ActionForm action={createActivityTypeAction.bind(null, slug)} className="flex items-end gap-2 border-t border-line p-5">
          <TextField name="label" label="New type" placeholder="e.g. Workshop" className="flex-1" />
          <SubmitButton size="sm">Add</SubmitButton>
        </ActionForm>
      ) : null}
    </Card>
  );
}
