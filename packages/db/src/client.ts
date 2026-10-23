import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { REPO_ROOT, resolveDatabaseFilePath } from "./paths";
import { SQLITE_TEMPLATE_BASE64 } from "./sqlite-template";

loadEnv({ path: path.join(REPO_ROOT, ".env"), quiet: true });

const VERCEL_DB_PATH = "/tmp/video-studio.db";
const VERCEL_STORAGE_ROOT = "/tmp/video-studio-storage";
const ENGINE_NAME = "libquery_engine-rhel-openssl-3.0.x.so.node";
const VERCEL_ENGINE_PATH = `/tmp/${ENGINE_NAME}`;

function isVercelRuntime(): boolean {
  return Boolean(process.env.VERCEL);
}

/**
 * Prisma's bundled fallback looks under cwd/packages/db/src/generated, which is
 * read-only (and often missing) on Vercel. Point it at a /tmp copy instead.
 */
function stagePrismaEngineForVercel(): void {
  if (!isVercelRuntime()) return;
  if (!existsSync(VERCEL_ENGINE_PATH)) {
    const srcCandidates = [
      path.join(process.cwd(), "packages/db/src/generated", ENGINE_NAME),
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), "generated", ENGINE_NAME),
      path.join("/var/task/packages/db/src/generated", ENGINE_NAME),
      path.join(REPO_ROOT, "packages/db/src/generated", ENGINE_NAME),
    ];
    const src = srcCandidates.find((p) => existsSync(p));
    if (!src) {
      throw new Error(
        `Prisma engine not found (${ENGINE_NAME}). Searched:\n${srcCandidates.join("\n")}`,
      );
    }
    copyFileSync(src, VERCEL_ENGINE_PATH);
  }
  process.env.PRISMA_QUERY_ENGINE_LIBRARY = VERCEL_ENGINE_PATH;
}

/** Seed /tmp SQLite from the embedded empty schema template. */
function ensureVercelSqlite(dbPath: string): void {
  if (existsSync(dbPath)) return;
  writeFileSync(dbPath, Buffer.from(SQLITE_TEMPLATE_BASE64, "base64"));
}

/** Resolve relative file: URLs against the monorepo root (Next cwd is apps/web). */
function resolveDatabaseUrl(): string {
  if (isVercelRuntime()) {
    stagePrismaEngineForVercel();
    ensureVercelSqlite(VERCEL_DB_PATH);
    // Ignore local .env STORAGE_ROOT — deploy FS is read-only outside /tmp.
    process.env.STORAGE_ROOT = VERCEL_STORAGE_ROOT;
    mkdirSync(VERCEL_STORAGE_ROOT, { recursive: true });
    return `file:${VERCEL_DB_PATH}`;
  }

  const dbFile = resolveDatabaseFilePath(process.env.DATABASE_URL);
  return `file:${dbFile}`;
}

process.env.DATABASE_URL = resolveDatabaseUrl();

// Load Prisma after Vercel engine path is set (ESM imports would hoist too early).
const require = createRequire(import.meta.url);
const { PrismaClient } = require("./generated/index.js") as typeof import("./generated");

const globalForPrisma = globalThis as unknown as { prisma?: InstanceType<typeof PrismaClient> };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export { PrismaClient };

/** SQLite Int bytes are already a number; keep helper for call-site compatibility. */
export function serializeAssetBytes(bytes: number | bigint | null | undefined): number {
  if (bytes == null) return 0;
  if (typeof bytes === "bigint") return Number(bytes);
  return bytes;
}
