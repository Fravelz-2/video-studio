import path from "node:path";
import { config as loadEnv } from "dotenv";
import { REPO_ROOT } from "./paths";

loadEnv({ path: path.join(REPO_ROOT, ".env"), quiet: true });
process.env.DATABASE_URL = `file:${path.join(REPO_ROOT, "storage", "dev.db")}`;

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
