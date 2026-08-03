/**
 * Copy canonical SQLite to storage/backups/ with rotation (keep last 5).
 *
 * Usage: pnpm db:backup
 */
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

function resolveDbFile() {
  const raw = process.env.DATABASE_URL?.trim();
  let dbFile = path.join(ROOT, "storage", "dev.db");
  if (raw?.startsWith("file:")) {
    const filePath = raw.slice("file:".length).split("?")[0] ?? "";
    if (filePath) {
      dbFile = path.isAbsolute(filePath)
        ? filePath
        : path.resolve(ROOT, filePath);
    }
  }
  return dbFile;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function main() {
  if (process.env.VERCEL) {
    console.error("db:backup skipped on Vercel (ephemeral FS)");
    process.exit(1);
  }

  const dbFile = resolveDbFile();
  if (!existsSync(dbFile)) {
    console.error(`SQLite missing: ${dbFile}\nRun: pnpm db:push:app`);
    process.exit(1);
  }
  const size = statSync(dbFile).size;
  if (size < 1024) {
    console.error(`SQLite too small (${size} B): ${dbFile}\nRun: pnpm db:push:app`);
    process.exit(1);
  }

  const backupDir = path.join(ROOT, "storage", "backups");
  mkdirSync(backupDir, { recursive: true });
  const dest = path.join(backupDir, `dev-${stamp()}.db`);
  copyFileSync(dbFile, dest);
  console.log(`db:backup → ${dest} (${size} B)`);

  // Also copy WAL/SHM if present (consistent-ish snapshot while idle)
  for (const suffix of ["-wal", "-shm"]) {
    const side = `${dbFile}${suffix}`;
    if (existsSync(side)) {
      const sideDest = `${dest}${suffix}`;
      copyFileSync(side, sideDest);
      console.log(`  + ${path.basename(sideDest)}`);
    }
  }

  const files = readdirSync(backupDir)
    .filter((f) => /^dev-\d{8}-\d{6}\.db$/.test(f))
    .map((f) => ({
      name: f,
      mtime: statSync(path.join(backupDir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime);

  for (const old of files.slice(KEEP)) {
    const full = path.join(backupDir, old.name);
    unlinkSync(full);
    for (const suffix of ["-wal", "-shm"]) {
      const side = `${full}${suffix}`;
      if (existsSync(side)) unlinkSync(side);
    }
    console.log(`rotated out ${old.name}`);
  }
}

main();
