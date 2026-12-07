import { requireWorkspace } from "@/platform/auth/session";
import { authorize } from "@/modules/workspace/context";
import { getPipeline } from "@/modules/deals/service";
import { DealForm } from "@/components/record-forms";
import { Card, PageHeader } from "@/components/ui/primitives";
import { createDealAction } from "../../_actions/crm";
import { pickerOptions } from "../../_lib/options";

export const dynamic = "force-dynamic";

export default async function NewDealPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pipeline?: string; companyId?: string; primaryContactId?: string; clientId?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await requireWorkspace(slug);
  authorize(ctx, "crm.write");
  const [options, { pipeline, pipelines }] = await Promise.all([pickerOptions(ctx), getPipeline(ctx, sp.pipeline)]);
  return (
    <>
      <PageHeader title="New deal" />
      <Card className="max-w-3xl p-6">
        <DealForm
          action={createDealAction.bind(null, slug)}
          {...options}
          pipelines={pipelines.map((p) => ({ value: p.id, label: p.name }))}
          stages={pipeline.stages.filter((s) => s.kind === "OPEN").map((s) => ({ value: s.id, label: s.name }))}
          values={{
            ownerUserId: ctx.userId,
            currency: pipeline.currency,
            companyId: sp.companyId ?? null,
            primaryContactId: sp.primaryContactId ?? null,
            clientId: sp.clientId ?? null,
          }}
          submitLabel="Create deal"
        />
      </Card>
    </>
  );
}
