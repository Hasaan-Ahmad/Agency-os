import { requireWorkspace } from "@/platform/auth/session";
import { authorize } from "@/modules/workspace/context";
import { ContactForm } from "@/components/record-forms";
import { Card, PageHeader } from "@/components/ui/primitives";
import { createContactAction } from "../../_actions/crm";
import { pickerOptions } from "../../_lib/options";

export const dynamic = "force-dynamic";

export default async function NewContactPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ companyId?: string }> }) {
  const { slug } = await params;
  const { companyId } = await searchParams;
  const ctx = await requireWorkspace(slug);
  authorize(ctx, "crm.write");
  const options = await pickerOptions(ctx);
  return (
    <>
      <PageHeader title="New contact" />
      <Card className="max-w-3xl p-6">
        <ContactForm
          action={createContactAction.bind(null, slug)}
          members={options.members}
          companies={options.companies}
          values={{ ownerUserId: ctx.userId, companyId: companyId ?? null }}
          submitLabel="Create contact"
        />
      </Card>
    </>
  );
}
