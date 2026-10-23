import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "./generated/index.js";
import {
  absoluteFromStorage,
  defaultDbFilePath,
  ensureStorageLayout,
  getStorageRoot,
  resolveDatabaseFilePath,
  stalePrismaCliDbPath,
} from "./paths";

export type LocalHealthLevel = "ok" | "warn" | "fail";

export type LocalHealthIssue = {
  level: LocalHealthLevel;
  code: string;
  message: string;
};

export type LocalHealthReport = {
  ok: boolean;
  dbPath: string;
  storageRoot: string;
  issues: LocalHealthIssue[];
};

export type IntegrityIssue = {
  assetId: string;
  storagePath: string;
  message: string;
};

function isVercel(): boolean {
  return Boolean(process.env.VERCEL);
}

/** Enable WAL + busy timeout on local SQLite (no-op on Vercel). */
export async function configureSqlitePragmas(
  client: Pick<PrismaClient, "$queryRawUnsafe">,
): Promise<void> {
  if (isVercel()) return;
  // Prisma forbids $executeRawUnsafe when SQLite returns a row (PRAGMA does).
  await client.$queryRawUnsafe("PRAGMA journal_mode=WAL");
  await client.$queryRawUnsafe("PRAGMA busy_timeout=5000");
  await client.$queryRawUnsafe("PRAGMA synchronous=NORMAL");
}

type IntegrityClient = {
  asset: {
    findMany: (args: {
      take: number;
      select: { id: true; storagePath: true };
      orderBy: { createdAt: "desc" };
    }) => Promise<Array<{ id: string; storagePath: string }>>;
  };
};

export type AssertLocalPersistenceOptions = {
  /** When true, missing/tiny DB is a hard fail. Default true locally. */
  requireDb?: boolean;
  /** Prisma client for a live query / optional integrity sample. */
  client?: Pick<PrismaClient, "$queryRawUnsafe"> & Partial<IntegrityClient>;
  /** Also sample Asset rows for missing files. Default false (doctor opts in). */
  checkIntegrity?: boolean;
  integrityLimit?: number;
};

/**
 * Ensure storage layout + readable SQLite. Never auto-deletes data.
 * On Vercel, returns a soft report (ephemeral FS is expected).
 */
export async function assertLocalPersistenceHealthy(
  opts: AssertLocalPersistenceOptions = {},
): Promise<LocalHealthReport> {
  const issues: LocalHealthIssue[] = [];
  const dbPath = resolveDatabaseFilePath();
  const storageRoot = getStorageRoot();
  ensureStorageLayout();

  if (isVercel()) {
    return {
      ok: true,
      dbPath,
      storageRoot,
      issues: [
        {
          level: "warn",
          code: "vercel-ephemeral",
          message:
            "Vercel uses ephemeral /tmp storage — projects are not durable across deploys",
        },
      ],
    };
  }

  const requireDb = opts.requireDb ?? true;
  const stale = stalePrismaCliDbPath();

  if (existsSync(stale) && path.resolve(stale) !== path.resolve(dbPath)) {
    issues.push({
      level: "warn",
      code: "stale-prisma-cli-db",
      message: `Found ${stale} — Prisma CLI may have written here; app uses ${dbPath}. Prefer \`pnpm db:push:app\`.`,
    });
  }

  if (!existsSync(dbPath)) {
    issues.push({
      level: requireDb ? "fail" : "warn",
      code: "db-missing",
      message: `SQLite missing at ${dbPath}. Run: pnpm db:push:app`,
    });
  } else {
    try {
      const size = statSync(dbPath).size;
      if (size < 1024) {
        issues.push({
          level: requireDb ? "fail" : "warn",
          code: "db-too-small",
          message: `SQLite at ${dbPath} is empty/tiny (${size} B). Run: pnpm db:push:app`,
        });
      }
    } catch (err) {
      issues.push({
        level: "fail",
        code: "db-unreadable",
        message: `Cannot stat ${dbPath}: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  if (opts.client && existsSync(dbPath)) {
    try {
      await opts.client.$queryRawUnsafe("SELECT 1");
    } catch (err) {
      issues.push({
        level: "fail",
        code: "db-query-failed",
        message: `SQLite query failed (${dbPath}): ${err instanceof Error ? err.message : String(err)}. Try pnpm db:push:app`,
      });
    }
  }

  if (opts.checkIntegrity && opts.client?.asset) {
    const missing = await checkAssetFileIntegrity(
      { asset: opts.client.asset },
      { limit: opts.integrityLimit ?? 50 },
    );
    for (const m of missing) {
      issues.push({
        level: "warn",
        code: "asset-file-missing",
        message: m.message,
      });
    }
  }

  mkdirSync(path.join(storageRoot, "backups"), { recursive: true });

  const ok = !issues.some((i) => i.level === "fail");
  return { ok, dbPath, storageRoot, issues };
}

/** Report Asset rows whose storagePath file is missing (does not delete). */
export async function checkAssetFileIntegrity(
  client: IntegrityClient,
  opts: { limit?: number } = {},
): Promise<IntegrityIssue[]> {
  const limit = opts.limit ?? 50;
  const rows = await client.asset.findMany({
    take: limit,
    select: { id: true, storagePath: true },
    orderBy: { createdAt: "desc" },
  });
  const issues: IntegrityIssue[] = [];
  for (const row of rows) {
    if (!row.storagePath?.trim()) {
      issues.push({
        assetId: row.id,
        storagePath: row.storagePath ?? "",
        message: `Asset ${row.id} has empty storagePath`,
      });
      continue;
    }
    try {
      const abs = absoluteFromStorage(row.storagePath);
      if (!existsSync(abs)) {
        issues.push({
          assetId: row.id,
          storagePath: row.storagePath,
          message: `Asset ${row.id} file missing: ${row.storagePath}`,
        });
      }
    } catch (err) {
      issues.push({
        assetId: row.id,
        storagePath: row.storagePath,
        message: `Asset ${row.id} bad path (${row.storagePath}): ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }
  return issues;
}

/** Format health report for console / doctor. */
export function formatLocalHealthReport(report: LocalHealthReport): string {
  const lines = [
    `db: ${report.dbPath}`,
    `storage: ${report.storageRoot}`,
    `status: ${report.ok ? "ok" : "FAIL"}`,
  ];
  for (const issue of report.issues) {
    const mark = issue.level === "ok" ? "✓" : issue.level === "warn" ? "⚠" : "✗";
    lines.push(`${mark} [${issue.code}] ${issue.message}`);
  }
  if (report.issues.length === 0) {
    lines.push(`✓ canonical db ready (${defaultDbFilePath()})`);
  }
  return lines.join("\n");
}
