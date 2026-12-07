import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { getBoard } from "@/modules/deals/service";
import { personName } from "@/components/display";
import { Input, LinkButton, PageHeader } from "@/components/ui/primitives";
import { DealBoard, type BoardColumn } from "./board";

export const dynamic = "force-dynamic";

export default async function DealsBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pipeline?: string; mine?: string; q?: string }>;
}) {
  const { slug } = await params;
  const { pipeline: pipelineId, mine, q } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const board = await getBoard(ctx, pipelineId, { ownerUserId: mine === "1" ? ctx.userId : undefined, q });
  const columns: BoardColumn[] = board.columns.map((c) => ({
    stageId: c.stage.id,
    name: c.stage.name,
    kind: c.stage.kind,
    probability: c.stage.probabilityPercent,
    count: c.count,
    totals: c.totals,
    deals: c.deals.map((d) => ({
      id: d.id,
      title: d.title,
      valueAmount: d.valueAmount?.toString() ?? null,
      currency: d.currency,
      company: d.company?.name ?? null,
      contact: d.primaryContact ? personName(d.primaryContact) : null,
      version: d.version,
    })),
  }));
  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { pipeline: pipelineId, mine, q, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    return p.toString() ? `?${p}` : "";
  };
  return (
    <>
      <PageHeader
        title="Deals"
        description={`${board.pipeline.name} pipeline. Drag cards between stages; moving to Lost asks for a reason.`}
        actions={
          <>
            <LinkButton variant="secondary" href={`/w/${slug}/deals/list`}>
              List view
            </LinkButton>
            {ctx.permissions.has("crm.write") ? <LinkButton href={`/w/${slug}/deals/new${pipelineId ? `?pipeline=${pipelineId}` : ""}`}>New deal</LinkButton> : null}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {board.pipelines.length > 1 ? (
          <nav aria-label="Pipelines" className="flex gap-1.5">
            {board.pipelines.map((p) => (
              <Link
                key={p.id}
                href={`/w/${slug}/deals${qs({ pipeline: p.id })}`}
                className={`rounded-full border px-3 py-1 text-xs ${p.id === board.pipeline.id ? "border-accent bg-accent-soft text-accent" : "border-line text-muted"}`}
              >
                {p.name}
              </Link>
            ))}
          </nav>
        ) : null}
        <Link
          href={`/w/${slug}/deals${qs({ mine: mine === "1" ? "" : "1" })}`}
          aria-pressed={mine === "1"}
          className={`rounded-full border px-3 py-1 text-xs ${mine === "1" ? "border-accent bg-accent-soft text-accent" : "border-line text-muted"}`}
        >
          My deals
        </Link>
        <form role="search" className="flex gap-2">
          {pipelineId ? <input type="hidden" name="pipeline" value={pipelineId} /> : null}
          {mine ? <input type="hidden" name="mine" value={mine} /> : null}
          <Input name="q" defaultValue={q} placeholder="Filter by title" className="h-8 w-48" aria-label="Filter deals" />
        </form>
      </div>
      <DealBoard slug={slug} columns={columns} canMove={ctx.permissions.has("deals.move")} />
    </>
  );
}
