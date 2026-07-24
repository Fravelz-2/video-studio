import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
/** Monorepo root (packages/db/src -> ../../..) */
export const REPO_ROOT = path.resolve(here, "../../..");

export function getStorageRoot(): string {
  const raw = process.env.STORAGE_ROOT ?? "./storage";
  return path.isAbsolute(raw) ? raw : path.resolve(REPO_ROOT, raw);
}

export function uploadsDir(assetId: string): string {
  return path.join(getStorageRoot(), "uploads", assetId);
}

export function exportsDir(jobId: string): string {
  return path.join(getStorageRoot(), "exports", jobId);
}

export function thumbsDir(jobId: string): string {
  return path.join(getStorageRoot(), "thumbs", jobId);
}

export function tmpDir(jobId: string): string {
  return path.join(getStorageRoot(), "tmp", jobId);
}

export function modelsDir(): string {
  return path.join(getStorageRoot(), "models");
}

export function musicDir(): string {
  return path.join(getStorageRoot(), "music");
}

export function logsPath(): string {
  return path.join(getStorageRoot(), "logs", "jobs.jsonl");
}

export function absoluteFromStorage(relOrAbs: string): string {
  if (path.isAbsolute(relOrAbs)) return relOrAbs;
  return path.join(getStorageRoot(), relOrAbs);
}

export function relativeToStorage(absPath: string): string {
  return path.relative(getStorageRoot(), absPath);
}
