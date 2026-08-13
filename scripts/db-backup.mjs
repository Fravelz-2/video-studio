/**
 * Postgres: print pg_dump hint. Legacy SQLite copy if DATABASE_URL is still file:.
 *
 * Usage: pnpm db:backup
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: path.join(ROOT, ".env"), quiet: true });

const KEEP = 5;

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function main() {
  const raw = process.env.DATABASE_URL?.trim() ?? "";
  if (/^postgres(ql)?:\/\//i.test(raw)) {
    const backupDir = path.join(ROOT, "storage", "backups");
    mkdirSync(backupDir, { recursive: true });
    const dest = path.join(backupDir, `pg-${stamp()}.sql`);
    const result = spawnSync("pg_dump", [raw, "-f", dest], { stdio: "inherit" });
    if (result.error || (result.status ?? 1) !== 0) {
      console.error(
        "db:backup: pg_dump failed or missing. Use:\n  pg_dump \"$DATABASE_URL\" -f storage/backups/manual.sql",
      );
      process.exit(result.status ?? 1);
    }
    console.log(`db:backup → ${dest}`);
    return;
  }

  console.error(
    "db:backup expects postgresql DATABASE_URL. See docs/ops/cloud-accounts.md",
  );
  process.exit(1);
}

main();
