import { requireWorkspace } from "@/platform/auth/session";
import { authorize } from "@/modules/workspace/context";
import { Card, PageHeader } from "@/components/ui/primitives";
import { createAccountAction } from "../../../_actions/analytics";
import { pickerOptions } from "../../../_lib/options";
import { AccountForm } from "../account-form";

export const dynamic = "force-dynamic";

export default async function NewAccountPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ clientId?: string }> }) {
  const { slug } = await params;
  const { clientId } = await searchParams;
  const ctx = await requireWorkspace(slug);
  authorize(ctx, "analytics.accounts.manage");
  const options = await pickerOptions(ctx);
  return (
    <>
      <PageHeader title="Add marketing account" description="Two datasets are created: one for imported reports and one for manual entries." />
      <Card className="max-w-3xl p-6">
        <AccountForm action={createAccountAction.bind(null, slug)} clients={options.clients} currencies={options.currencies} values={{ clientId: clientId ?? null }} submitLabel="Add account" />
      </Card>
    </>
  );
}
