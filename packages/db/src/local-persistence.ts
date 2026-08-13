import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "./generated/index.js";
import { isPostgresUrl } from "./client";
import {
  absoluteFromStorage,
  defaultDbFilePath,
  ensureStorageLayout,
  getStorageRoot,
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

/** No-op on Postgres (and Vercel). Kept for call-site compatibility. */
export async function configureSqlitePragmas(
  _client: Pick<PrismaClient, "$queryRawUnsafe">,
): Promise<void> {
  return;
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
  requireDb?: boolean;
  client?: Pick<PrismaClient, "$queryRawUnsafe"> & Partial<IntegrityClient>;
  checkIntegrity?: boolean;
  integrityLimit?: number;
};

/**
 * Storage layout + live DB query. Postgres is required at runtime.
 */
export async function assertLocalPersistenceHealthy(
  opts: AssertLocalPersistenceOptions = {},
): Promise<LocalHealthReport> {
  const issues: LocalHealthIssue[] = [];
  const dbPath = process.env.DATABASE_URL?.trim() || "(unset)";
  const storageRoot = getStorageRoot();
  ensureStorageLayout();

  const requireDb = opts.requireDb ?? true;

  if (!isPostgresUrl(dbPath)) {
    issues.push({
      level: requireDb ? "fail" : "warn",
      code: "db-not-postgres",
      message:
        "DATABASE_URL must be postgresql://… (docker compose -f docker-compose.postgres.yml up -d). See docs/ops/cloud-accounts.md",
    });
  } else if (opts.client) {
    try {
      await opts.client.$queryRawUnsafe("SELECT 1");
    } catch (err) {
      issues.push({
        level: requireDb ? "fail" : "warn",
        code: "db-query-failed",
        message: `Postgres query failed: ${err instanceof Error ? err.message : String(err)}. Is postgres up? pnpm db:push`,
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
    lines.push(`✓ postgres ready (${defaultDbFilePath()} unused)`);
  }
  return lines.join("\n");
}
