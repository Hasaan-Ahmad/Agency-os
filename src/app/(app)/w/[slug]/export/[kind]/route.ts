// CSV export (EXPORT-001). Workspace and permission are checked like any page.
import { requireWorkspace } from "@/platform/auth/session";
import { AuthorizationError } from "@/platform/errors";
import { EXPORT_KINDS, exportCsv, type ExportKind } from "@/modules/exports/service";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; kind: string }> }) {
  const { slug, kind } = await params;
  if (!EXPORT_KINDS.includes(kind as ExportKind)) return new Response("Not found", { status: 404 });
  const ctx = await requireWorkspace(slug);
  try {
    const { filename, csv } = await exportCsv(ctx, kind as ExportKind);
    return new Response("﻿" + csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AuthorizationError) return new Response("Forbidden", { status: 403 });
    throw error;
  }
}
