// Test fixtures: users and workspaces created directly (bypassing HTTP auth).
import { randomUUID } from "node:crypto";
import { inject } from "vitest";

// Must run before the Prisma client module is imported.
process.env.DATABASE_URL = inject("databaseUrl");
// Test-only app configuration (never used outside the test database).
process.env.APP_URL ??= "http://localhost:3000";
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-0123456789";
process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.STORAGE_LOCAL_PATH = `./.data/test-files-${randomUUID().slice(0, 8)}`;

const { prisma } = await import("@/platform/db");
const { createWorkspace } = await import("@/modules/workspace/bootstrap");
const { loadWorkspaceContext } = await import("@/modules/workspace/context");

export { prisma };

export async function createUser(name = "Test User") {
  const id = randomUUID();
  await prisma.user.create({
    data: { id, name, email: `${id}@example.test`, emailVerified: true },
  });
  return id;
}

export async function createTestWorkspace(opts: { role?: "owner" | "admin" | "member" | "viewer"; currency?: string } = {}) {
  const ownerId = await createUser("Owner");
  const { workspaceId, slug } = await createWorkspace({
    name: `Test ${randomUUID().slice(0, 6)}`,
    ownerUserId: ownerId,
    kind: "BUSINESS",
    defaultCurrency: opts.currency ?? "USD",
    timezone: "UTC",
  });
  let userId = ownerId;
  if (opts.role && opts.role !== "owner") {
    userId = await createUser(opts.role);
    await prisma.member.create({
      data: { id: randomUUID(), organizationId: workspaceId, userId, role: opts.role, createdAt: new Date() },
    });
  }
  const ctx = await loadWorkspaceContext(userId, slug);
  if (!ctx) throw new Error("context not loaded");
  const ownerCtx = (await loadWorkspaceContext(ownerId, slug))!;
  return { ctx, ownerCtx, workspaceId, slug };
}
