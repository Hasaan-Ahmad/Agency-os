// Background worker (Architecture §18): separate process, same codebase.
// Runs pg-boss schedules and maintenance; writes a heartbeat for /api/health/ready.
process.env.AGENCY_OS_SERVICE = "worker";

import "dotenv/config";
import { hostname } from "node:os";
import { PgBoss } from "pg-boss";
import { prisma } from "@/platform/db";
import { logger } from "@/platform/logger";
import { deleteFile } from "@/platform/storage";

const WORKER_ID = `${hostname()}-${process.pid}`;
const HEARTBEAT_MS = 30_000;
const IMPORT_ROWS_KEEP_DAYS = 30;

async function heartbeat() {
  await prisma.workerHeartbeat.upsert({
    where: { id: WORKER_ID },
    create: { id: WORKER_ID, lastSeenAt: new Date() },
    update: { lastSeenAt: new Date() },
  });
}

/**
 * Daily maintenance: delete import source files past their retention date
 * (Architecture §19), drop per-row import detail of finished imports after 30
 * days, expire sessions and invitations, and clear stale heartbeats.
 * Soft-deleted CRM records are kept (restorable); see Architecture §0.
 */
async function maintenance() {
  const now = new Date();
  const files = await prisma.fileObject.findMany({ where: { deleteAfter: { lt: now } }, select: { id: true, storageKey: true }, take: 1000 });
  for (const file of files) {
    await prisma.importBatch.updateMany({ where: { fileId: file.id }, data: { fileId: null } });
    await deleteFile(file.storageKey);
    await prisma.fileObject.delete({ where: { id: file.id } });
  }
  const cutoff = new Date(now.getTime() - IMPORT_ROWS_KEEP_DAYS * 24 * 60 * 60 * 1000);
  const rows = await prisma.importRow.deleteMany({
    where: { batch: { status: { in: ["COMPLETED", "CANCELLED", "FAILED", "REVERTED"] }, createdAt: { lt: cutoff } } },
  });
  const sessions = await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  const invitations = await prisma.invitation.updateMany({
    where: { status: "pending", expiresAt: { lt: now } },
    data: { status: "expired" },
  });
  await prisma.workerHeartbeat.deleteMany({ where: { lastSeenAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } } });
  logger.info(
    { kind: "maintenance.done", deletedFiles: files.length, purgedImportRows: rows.count, expiredSessions: sessions.count, expiredInvitations: invitations.count },
    "Maintenance completed",
  );
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const boss = new PgBoss({ connectionString, max: 5 });
  boss.on("error", (error) => logger.error({ kind: "pgboss.error", err: error.message }, "pg-boss error"));
  await boss.start();

  await boss.createQueue("maintenance.cleanup");
  await boss.schedule("maintenance.cleanup", "15 3 * * *", null, { tz: "UTC" });
  await boss.work("maintenance.cleanup", async () => {
    await maintenance();
  });

  await heartbeat();
  const timer = setInterval(() => {
    heartbeat().catch((error) => logger.error({ kind: "heartbeat.failed", err: (error as Error).message }, "Heartbeat failed"));
  }, HEARTBEAT_MS);
  logger.info({ kind: "worker.started", workerId: WORKER_ID }, "Worker started");

  const shutdown = async (signal: string) => {
    logger.info({ kind: "worker.stopping", signal }, "Worker stopping");
    clearInterval(timer);
    await boss.stop({ graceful: true, timeout: 30_000 });
    await prisma.workerHeartbeat.deleteMany({ where: { id: WORKER_ID } });
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  logger.fatal({ kind: "worker.crashed", err: (error as Error).message }, "Worker crashed");
  process.exit(1);
});
