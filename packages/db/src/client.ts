import path from "node:path";
import { config as loadEnv } from "dotenv";
import { REPO_ROOT } from "./paths";

loadEnv({ path: path.join(REPO_ROOT, ".env"), quiet: true });

/** Resolve relative file: URLs against the monorepo root (Next cwd is apps/web). */
function resolveDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) {
    return `file:${path.join(REPO_ROOT, "storage", "dev.db")}`;
  }
  if (raw.startsWith("file:")) {
    const filePath = raw.slice("file:".length);
    if (path.isAbsolute(filePath)) return raw;
    return `file:${path.resolve(REPO_ROOT, filePath)}`;
  }
  return raw;
}

process.env.DATABASE_URL = resolveDatabaseUrl();

import { PrismaClient } from "./generated";



const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export { PrismaClient };
