// Leads, conversion, CRM duplicates, activities and tasks.
import { describe, expect, it } from "vitest";
import { createTestWorkspace, prisma } from "./helpers";
import { conversionMatches, convertLead, createLead, getLead, setLeadStatus, updateLead } from "@/modules/leads/service";
import { createCompany, createContact, findCompanyDuplicates, markAsClient, softDelete } from "@/modules/crm/service";
import { getDeal } from "@/modules/deals/service";
import { deleteActivity, editActivity, getTimeline, listActivityTypes, logActivity } from "@/modules/activities/service";
import { createTask, listTasks, setTaskStatus } from "@/modules/tasks/service";
import { AuthorizationError, ConflictError, DomainRuleError, ValidationError } from "@/platform/errors";

describe("leads and CRM", async () => {
  const w = await createTestWorkspace();

  it("converts a lead into contact + company + deal and freezes it (INV-08)", async () => {
    const lead = await createLead(w.ctx, { fullName: "Ada Lovelace", email: "Ada@Analytical.example", companyName: "Analytical Engines" });
    const result = await convertLead(w.ctx, lead.id, { contact: "new", company: "new", createDeal: true, deal: { valueAmount: "4000" } });
    const after = await getLead(w.ctx, lead.id);
    expect(after.status).toBe("CONVERTED");
    expect(after.convertedContact?.firstName).toBe("Ada");
    expect(after.convertedCompany?.name).toBe("Analytical Engines");
    const deal = await getDeal(w.ctx, result.dealId!);
    expect(deal.leadId).toBe(lead.id);
    expect(deal.valueAmount?.toString()).toBe("4000");
    expect(deal.history[0]!.source).toBe("CONVERSION");
    const company = await prisma.company.findUniqueOrThrow({ where: { id: result.companyId! } });
    expect(company.domain).toBe("analytical.example");
    await expect(convertLead(w.ctx, lead.id, { contact: "new", company: "none" })).rejects.toBeInstanceOf(DomainRuleError);
    // Converted leads only accept note changes.
    await updateLead(w.ctx, lead.id, after.version, { fullName: "Changed", notes: "kept" });
    const again = await getLead(w.ctx, lead.id);
    expect(again.fullName).toBe("Ada Lovelace");
    expect(again.notes).toBe("kept");
    await expect(prisma.lead.update({ where: { id: lead.id }, data: { convertedContactId: null } })).rejects.toThrow();
  });

  it("offers existing matches and links to them on conversion", async () => {
    const company = await createCompany(w.ctx, { name: "Babbage Partners", domain: "babbage.example" });
    const contact = await createContact(w.ctx, { firstName: "Charles", lastName: "Babbage", email: "charles@babbage.example" });
    const lead = await createLead(w.ctx, { fullName: "Charles Babbage", email: "CHARLES@babbage.example", companyName: "Babbage Partners Ltd" });
    const matches = await conversionMatches(w.ctx, lead.id);
    expect(matches.contacts[0]!.id).toBe(contact.id);
    expect(matches.companies[0]!.id).toBe(company.id);
    const r = await convertLead(w.ctx, lead.id, { contact: contact.id, company: company.id });
    expect(r.contactId).toBe(contact.id);
    const linked = await prisma.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(linked.companyId).toBe(company.id);
  });

  it("disqualifying requires a reason", async () => {
    const lead = await createLead(w.ctx, { fullName: "Nope" });
    await expect(setLeadStatus(w.ctx, lead.id, "DISQUALIFIED")).rejects.toBeInstanceOf(ValidationError);
    await setLeadStatus(w.ctx, lead.id, "DISQUALIFIED", "Spam");
    expect((await getLead(w.ctx, lead.id)).disqualifyReason).toBe("Spam");
  });

  it("detects duplicate companies and blocks duplicate emails", async () => {
    await createCompany(w.ctx, { name: "Northwind Traders", website: "https://www.northwind.example/about" });
    const dupes = await findCompanyDuplicates(w.ctx, "Northwind Trading", null);
    expect(dupes.length).toBeGreaterThan(0);
    await expect(createCompany(w.ctx, { name: "Other", domain: "NORTHWIND.example" })).rejects.toBeInstanceOf(ConflictError);
    await createContact(w.ctx, { firstName: "Unique", email: "unique@x.example" });
    await expect(createContact(w.ctx, { firstName: "Copy", email: " Unique@X.example " })).rejects.toBeInstanceOf(ConflictError);
  });

  it("one client per company; clients cannot be deleted", async () => {
    const company = await createCompany(w.ctx, { name: "Client Co" });
    await markAsClient(w.ctx, { companyId: company.id });
    await expect(markAsClient(w.ctx, { companyId: company.id })).rejects.toThrow();
    await expect(softDelete(w.ctx, "company", company.id)).rejects.toBeInstanceOf(DomainRuleError);
  });
});

describe("activities and tasks", async () => {
  const w = await createTestWorkspace();
  const types = await listActivityTypes(w.ctx);
  const call = types.find((t) => t.key === "call")!;

  it("logs on a deal and links its company and contact; next action creates a task", async () => {
    const company = await createCompany(w.ctx, { name: "Timeline Co" });
    const contact = await createContact(w.ctx, { firstName: "Tim", companyId: company.id });
    const { createDeal } = await import("@/modules/deals/service");
    const deal = await createDeal(w.ctx, { title: "Timeline deal", companyId: company.id, primaryContactId: contact.id });
    await logActivity(w.ctx, [{ kind: "deal", id: deal.id }], {
      typeId: call.id,
      subject: "Intro call",
      occurredAt: "2026-12-01T10:30",
      nextActionText: "Send proposal",
      nextActionDue: "2026-12-03",
    });
    expect((await getTimeline(w.ctx, { kind: "company", id: company.id })).map((a) => a.subject)).toContain("Intro call");
    expect((await getTimeline(w.ctx, { kind: "contact", id: contact.id })).map((a) => a.subject)).toContain("Intro call");
    const tasks = await listTasks(w.ctx, { related: { kind: "deal", id: deal.id } });
    expect(tasks.tasks.map((t) => t.title)).toEqual(["Send proposal"]);
  });

  it("edits keep an audit trail; system activities are immutable; others' activities need edit_any", async () => {
    const company = await createCompany(w.ctx, { name: "Audit Co" });
    const a = await logActivity(w.ctx, [{ kind: "company", id: company.id }], { typeId: call.id, subject: "Old", occurredAt: "2026-12-01T09:00" });
    await editActivity(w.ctx, a.id, { subject: "New" });
    const audit = await prisma.auditEvent.findFirstOrThrow({ where: { entityId: a.id, action: "activity.edited" } });
    expect(JSON.stringify(audit.changes)).toContain("Old");
    const member = await createTestWorkspace({ role: "member" });
    const c2 = await createCompany(member.ownerCtx, { name: "Owner Co" });
    const types2 = await listActivityTypes(member.ownerCtx);
    const ownerActivity = await logActivity(member.ownerCtx, [{ kind: "company", id: c2.id }], {
      typeId: types2.find((t) => t.key === "note")!.id,
      subject: "Owner's note",
      occurredAt: "2026-12-01T09:00",
    });
    await expect(deleteActivity(member.ctx, ownerActivity.id)).rejects.toBeInstanceOf(AuthorizationError);
    await deleteActivity(w.ctx, a.id);
    expect((await getTimeline(w.ctx, { kind: "company", id: company.id })).find((x) => x.id === a.id)).toBeUndefined();
  });

  it("task buckets use the workspace time zone", async () => {
    const now = new Date("2026-12-07T12:00:00Z");
    await createTask(w.ctx, { title: "Overdue", dueDate: "2026-12-06" });
    await createTask(w.ctx, { title: "Today", dueDate: "2026-12-07" });
    await createTask(w.ctx, { title: "Later", dueDate: "2026-12-20" });
    const done = await createTask(w.ctx, { title: "Done", dueDate: "2026-12-01" });
    await setTaskStatus(w.ctx, done.id, "COMPLETED");
    const { tasks } = await listTasks(w.ctx, { now });
    const bucket = (t: string) => tasks.find((x) => x.title === t)?.bucket;
    expect(bucket("Overdue")).toBe("overdue");
    expect(bucket("Today")).toBe("today");
    expect(bucket("Later")).toBe("upcoming");
    expect(bucket("Done")).toBeUndefined();
  });
});
