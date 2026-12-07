import Link from "next/link";
import { requireWorkspace } from "@/platform/auth/session";
import { search } from "@/modules/search/service";
import { Badge, Card, EmptyState, Input, PageHeader } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

const KIND = { company: ["Company", "companies"], contact: ["Contact", "contacts"], lead: ["Lead", "leads"], deal: ["Deal", "deals"], task: ["Task", "tasks"] } as const;

export default async function SearchPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string }> }) {
  const { slug } = await params;
  const { q = "" } = await searchParams;
  const ctx = await requireWorkspace(slug);
  const hits = await search(ctx, q);
  return (
    <>
      <PageHeader title="Search" description="Companies, contacts, leads, deals and tasks. Close spellings match too." />
      <form role="search" className="mb-4">
        <Input name="q" defaultValue={q} placeholder="Type at least 2 characters" autoFocus className="max-w-md" aria-label="Search everything" />
      </form>
      {q.trim().length < 2 ? null : (
        <Card>
          {hits.length === 0 ? (
            <EmptyState title={`Nothing found for “${q}”`} />
          ) : (
            <ul className="divide-y divide-line">
              {hits.map((h) => (
                <li key={`${h.kind}:${h.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <Badge>{KIND[h.kind][0]}</Badge>
                  <Link href={h.kind === "task" ? `/w/${slug}/tasks` : `/w/${slug}/${KIND[h.kind][1]}/${h.id}`} className="font-medium hover:underline">
                    {h.title}
                  </Link>
                  {h.subtitle ? <span className="text-muted">{h.subtitle}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
