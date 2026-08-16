import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createRequire } from "node:module";
import { REPO_ROOT } from "./paths";

loadEnv({ path: path.join(REPO_ROOT, ".env"), quiet: true });

/** Placeholder for `prisma generate` / CI typecheck only — not a runtime or Docker DB. */
const DEFAULT_POSTGRES =
  "postgresql://studio:studio@127.0.0.1:5432/video_studio";

export function isPostgresUrl(raw: string | undefined | null): boolean {
  return /^postgres(ql)?:\/\//i.test((raw ?? "").trim());
}

/**
 * Postgres-only. Dummy URL is OK for `prisma generate` / CI typecheck.
 * Runtime (web/worker) must set a real Neon `DATABASE_URL`.
 */
function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() ?? "";
  if (isPostgresUrl(raw)) return raw;
  return DEFAULT_POSTGRES;
}

process.env.DATABASE_URL = resolveDatabaseUrl();

const require = createRequire(import.meta.url);
const { PrismaClient } = require("./generated/index.js") as typeof import("./generated");

const globalForPrisma = globalThis as unknown as {
  prisma?: InstanceType<typeof PrismaClient>;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export { PrismaClient };
