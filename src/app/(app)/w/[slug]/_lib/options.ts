// Option lists for record pickers (workspace-scoped).
import { prisma } from "@/platform/db";
import { authorize, type WorkspaceContext } from "@/modules/workspace/context";
import { memberOptions } from "@/modules/members/service";
import { clientDisplayName } from "@/modules/crm/service";
import { CURRENCIES } from "@/shared/currencies";

export async function pickerOptions(ctx: WorkspaceContext) {
  authorize(ctx, "workspace.read");
  const base = { workspaceId: ctx.workspaceId, deletedAt: null, archivedAt: null };
  const [members, companies, contacts, clients] = await Promise.all([
    memberOptions(ctx),
    prisma.company.findMany({ where: base, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 1000 }),
    prisma.contact.findMany({ where: base, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" }, take: 1000 }),
    prisma.client.findMany({
      where: { workspaceId: ctx.workspaceId, status: { not: "FORMER" } },
      include: { company: { select: { name: true } }, contact: { select: { firstName: true, lastName: true } } },
      take: 1000,
    }),
  ]);
  return {
    members,
    companies: companies.map((c) => ({ value: c.id, label: c.name })),
    contacts: contacts.map((c) => ({ value: c.id, label: [c.firstName, c.lastName].filter(Boolean).join(" ") })),
    clients: clients.map((c) => ({ value: c.id, label: clientDisplayName(c) })).sort((a, b) => a.label.localeCompare(b.label)),
    currencies: CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` })),
  };
}
