/**
 * Push Prisma schema to DATABASE_URL (Postgres).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: path.join(ROOT, ".env"), quiet: true });

const raw = process.env.DATABASE_URL?.trim();
const url =
  raw && /^postgres(ql)?:\/\//i.test(raw)
    ? raw
    : "postgresql://studio:studio@127.0.0.1:5432/video_studio";
console.log(`db:push:app → ${url.replace(/:[^:@/]+@/, ":***@")}`);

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
