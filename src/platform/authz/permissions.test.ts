import { describe, expect, it } from "vitest";
import { canChangeRole, invitableRoles, permissionsFor } from "./permissions";

describe("role permissions (Architecture §21.3)", () => {
  it("viewers read and report but never write", () => {
    const viewer = permissionsFor("viewer");
    expect(viewer.has("workspace.read")).toBe(true);
    expect(viewer.has("reports.generate")).toBe(true);
    expect(viewer.has("crm.write")).toBe(false);
    expect(viewer.has("deals.move")).toBe(false);
    expect(viewer.has("exports.crm")).toBe(false);
  });

  it("members work the pipeline but cannot configure or delete", () => {
    const member = permissionsFor("member");
    expect(member.has("crm.write")).toBe(true);
    expect(member.has("deals.move")).toBe(true);
    expect(member.has("leads.convert")).toBe(true);
    expect(member.has("pipelines.configure")).toBe(false);
    expect(member.has("crm.delete")).toBe(false);
    expect(member.has("deals.reopen")).toBe(false);
    expect(member.has("imports.revert")).toBe(false);
  });

  it("admins configure; only owners manage owners", () => {
    expect(permissionsFor("admin").has("pipelines.configure")).toBe(true);
    expect(permissionsFor("admin").has("members.manage_owners")).toBe(false);
    expect(permissionsFor("owner").has("members.manage_owners")).toBe(true);
    expect(permissionsFor("bogus").size).toBe(0);
  });

  it("INV-21: role change rules", () => {
    const base = { actorUserId: "a", targetUserId: "b", targetCurrentRole: "member" as const };
    expect(canChangeRole({ ...base, actorRole: "admin", newRole: "viewer" })).toBeNull();
    expect(canChangeRole({ ...base, actorRole: "admin", newRole: "owner" })).toMatch(/owners/);
    expect(canChangeRole({ ...base, actorRole: "member", newRole: "viewer" })).toMatch(/permission/);
    expect(canChangeRole({ ...base, actorRole: "owner", targetUserId: "a", newRole: "admin" })).toMatch(/own role/);
    expect(invitableRoles("admin")).not.toContain("owner");
  });
});
