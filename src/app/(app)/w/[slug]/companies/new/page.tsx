import { requireWorkspace } from "@/platform/auth/session";
import { authorize } from "@/modules/workspace/context";
import { memberOptions } from "@/modules/members/service";
import { CompanyForm } from "@/components/record-forms";
import { Card, PageHeader } from "@/components/ui/primitives";
import { createCompanyAction } from "../../_actions/crm";

export const dynamic = "force-dynamic";

export default async function NewCompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireWorkspace(slug);
  authorize(ctx, "crm.write");
  const members = await memberOptions(ctx);
  return (
    <>
      <PageHeader title="New company" />
      <Card className="max-w-3xl p-6">
        <CompanyForm action={createCompanyAction.bind(null, slug)} members={members} values={{ ownerUserId: ctx.userId }} submitLabel="Create company" />
      </Card>
    </>
  );
}
