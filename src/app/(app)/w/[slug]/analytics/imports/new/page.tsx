import { requireWorkspace } from "@/platform/auth/session";
import { authorize } from "@/modules/workspace/context";
import { getConfig } from "@/platform/config";
import { listAccounts } from "@/modules/analytics/service";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { uploadImportAction } from "../../../_actions/analytics";
import { UploadForm } from "./upload-form";

export const dynamic = "force-dynamic";

export default async function NewImportPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ account?: string }> }) {
  const { slug } = await params;
  const { account } = await searchParams;
  const ctx = await requireWorkspace(slug);
  authorize(ctx, "imports.run");
  const accounts = await listAccounts(ctx);
  const datasets = accounts.flatMap((a) => a.datasets.filter((d) => d.adapterId !== "manual").map((d) => ({ value: d.id, label: `${a.name} — ${d.name}`, accountId: a.id })));
  return (
    <>
      <PageHeader title="Import CSV" description="Step 1 of 3: upload. Next you check the column mapping, then review before anything is saved." />
      <Card className="max-w-2xl p-6">
        {datasets.length === 0 ? (
          <EmptyState
            title="Add a marketing account first"
            action={ctx.permissions.has("analytics.accounts.manage") ? <LinkButton href={`/w/${slug}/analytics/accounts/new`}>Add account</LinkButton> : null}
          />
        ) : (
          <UploadForm
            action={uploadImportAction.bind(null, slug)}
            datasets={datasets.map(({ value, label }) => ({ value, label }))}
            defaultDataset={datasets.find((d) => d.accountId === account)?.value}
            maxMb={Math.round(getConfig().UPLOAD_MAX_BYTES / 1048576)}
          />
        )}
      </Card>
    </>
  );
}
