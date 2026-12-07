import { requireWorkspace } from "@/platform/auth/session";
import { listPipelines } from "@/modules/deals/service";
import { ActionButton } from "@/components/action-button";
import { ActionForm, SubmitButton, TextField } from "@/components/form";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { addStageAction, deleteStageAction, moveStageAction, renamePipelineAction, updateStageAction } from "../../_actions/settings";

export const dynamic = "force-dynamic";

export default async function PipelineSettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireWorkspace(slug);
  const pipelines = await listPipelines(ctx);
  const canEdit = ctx.permissions.has("pipelines.configure");
  return (
    <div className="space-y-6">
      {pipelines.map((pipeline) => {
        const open = pipeline.stages.filter((s) => s.kind === "OPEN");
        const closed = pipeline.stages.filter((s) => s.kind !== "OPEN");
        return (
          <Card key={pipeline.id}>
            <CardHeader title={pipeline.name} description={`Currency ${pipeline.currency}. Won and Lost are fixed at the end; open stages can be renamed, reordered, added and removed when empty.`} />
            {canEdit ? (
              <ActionForm action={renamePipelineAction.bind(null, slug, pipeline.id)} className="flex items-end gap-2 border-b border-line p-5">
                <TextField name="name" label="Pipeline name" defaultValue={pipeline.name} className="max-w-xs flex-1" />
                <SubmitButton size="sm">Rename</SubmitButton>
              </ActionForm>
            ) : null}
            <ol className="divide-y divide-line">
              {[...open, ...closed].map((stage, i) => (
                <li key={stage.id} className="flex flex-wrap items-end gap-3 px-5 py-3">
                  <span className="tabular w-6 pb-2 text-xs text-faint">{i + 1}</span>
                  <ActionForm action={updateStageAction.bind(null, slug, stage.id)} className="flex flex-1 flex-wrap items-end gap-2">
                    <fieldset disabled={!canEdit} className="flex flex-1 flex-wrap items-end gap-2">
                      <TextField name="name" label="Stage" defaultValue={stage.name} className="min-w-40 flex-1" />
                      <TextField
                        name="probabilityPercent"
                        label="Win %"
                        inputMode="numeric"
                        defaultValue={stage.probabilityPercent?.toString() ?? ""}
                        className="w-24"
                      />
                    </fieldset>
                    {canEdit ? (
                      <SubmitButton size="sm" variant="secondary">
                        Save
                      </SubmitButton>
                    ) : null}
                  </ActionForm>
                  {stage.kind !== "OPEN" ? (
                    <Badge tone={stage.kind === "WON" ? "positive" : "neutral"} className="mb-2">
                      {stage.kind === "WON" ? "Won" : "Lost"}
                    </Badge>
                  ) : canEdit ? (
                    <div className="flex gap-1 pb-0.5">
                      <ActionButton variant="ghost" size="sm" action={moveStageAction.bind(null, slug, stage.id, "up")} disabled={i === 0} aria-label={`Move ${stage.name} up`}>
                        ↑
                      </ActionButton>
                      <ActionButton
                        variant="ghost"
                        size="sm"
                        action={moveStageAction.bind(null, slug, stage.id, "down")}
                        disabled={i === open.length - 1}
                        aria-label={`Move ${stage.name} down`}
                      >
                        ↓
                      </ActionButton>
                      <ActionButton variant="ghost" size="sm" action={deleteStageAction.bind(null, slug, stage.id)} confirmText="Confirm delete">
                        Delete
                      </ActionButton>
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
            {canEdit ? (
              <ActionForm action={addStageAction.bind(null, slug, pipeline.id)} className="flex flex-wrap items-end gap-2 border-t border-line p-5">
                <TextField name="name" label="New stage" placeholder="e.g. Discovery call" className="min-w-40 flex-1" />
                <TextField name="probabilityPercent" label="Win %" inputMode="numeric" className="w-24" />
                <SubmitButton size="sm">Add stage</SubmitButton>
              </ActionForm>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}
