import { requireWorkspace } from "@/platform/auth/session";
import { authorize } from "@/modules/workspace/context";
import { memberOptions } from "@/modules/members/service";
import { LeadForm } from "@/components/record-forms";
import { Card, PageHeader } from "@/components/ui/primitives";
import { createLeadAction } from "../../_actions/crm";

export const dynamic = "force-dynamic";

export default async function NewLeadPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireWorkspace(slug);
  authorize(ctx, "crm.write");
  const members = await memberOptions(ctx);
  return (
    <>
      <PageHeader title="New lead" description="Leads stay separate from contacts until you convert them." />
      <Card className="max-w-3xl p-6">
        <LeadForm action={createLeadAction.bind(null, slug)} members={members} values={{ ownerUserId: ctx.userId }} submitLabel="Create lead" />
      </Card>
    </>
  );
}
