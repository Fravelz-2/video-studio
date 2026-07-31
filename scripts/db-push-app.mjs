/**
 * Push Prisma schema to the same SQLite file the app/smokes resolve
 * (repo-root storage/dev.db), avoiding prisma/storage/dev.db drift.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: path.join(ROOT, ".env"), quiet: true });

const raw = process.env.DATABASE_URL?.trim();
let dbFile = path.join(ROOT, "storage", "dev.db");
if (raw?.startsWith("file:")) {
  const filePath = raw.slice("file:".length);
  dbFile = path.isAbsolute(filePath) ? filePath : path.resolve(ROOT, filePath);
}
const url = `file:${dbFile}`;
console.log(`db:push:app → ${url}`);

const result = spawnSync(
  "pnpm",
  ["exec", "prisma", "db", "push", "--skip-generate"],
  {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  },
);
process.exit(result.status ?? 1);
