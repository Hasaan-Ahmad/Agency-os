// Local file storage adapter (Architecture §19). Server-generated keys only;
// user filenames never reach the file system. Writes are atomic (temp + rename).
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { getConfig } from "./config";

function root(): string {
  return path.resolve(/*turbopackIgnore: true*/ getConfig().STORAGE_LOCAL_PATH);
}

function resolveKey(key: string): string {
  if (!/^ws\/[A-Za-z0-9_-]+\/[a-z_]+\/\d{4}\/\d{2}\/[0-9a-f-]{36}$/.test(key)) throw new Error("Invalid storage key");
  const full = path.resolve(root(), key);
  if (!full.startsWith(root() + path.sep)) throw new Error("Invalid storage key");
  return full;
}

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function putFile(workspaceId: string, purpose: string, bytes: Uint8Array): Promise<{ key: string; fileId: string }> {
  const fileId = randomUUID();
  const now = new Date();
  const key = `ws/${workspaceId}/${purpose}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${fileId}`;
  const full = resolveKey(key);
  await mkdir(path.dirname(full), { recursive: true });
  const temp = `${full}.${randomUUID()}.tmp`;
  await writeFile(temp, bytes, { flush: true });
  await rename(temp, full);
  return { key, fileId };
}

export async function getFile(key: string): Promise<Buffer> {
  return readFile(resolveKey(key));
}

export async function deleteFile(key: string): Promise<void> {
  await rm(resolveKey(key), { force: true });
}
