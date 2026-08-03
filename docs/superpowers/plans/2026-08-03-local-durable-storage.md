# Local Durable Storage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden local SQLite + `storage/` so editing persists reliably, with backups and clear Vercel demo messaging.

**Architecture:** Keep Prisma SQLite as the DB. Centralize path resolution and health/backup helpers in `@video-studio/db`. Wire health into web instrumentation + worker startup. Extend `doctor:env`. Add `pnpm db:backup`. Show a Vercel-only demo banner.

**Tech Stack:** Prisma 6, SQLite (WAL), Node `fs`, Next.js 16 instrumentation, existing `doctor-env.ts`.

## Global Constraints

- No Postgres/Turso; Vercel stays ephemeral `/tmp`.
- Do not auto-delete orphaned DB rows or files.
- Do not commit secrets or `*.db` binaries.
- Prefer Spanish UI copy for the demo banner.
- Skip health/WAL/backups when `process.env.VERCEL` is set.

---

### Task 1: Canonical DB path + storage layout helpers

**Files:**
- Modify: `packages/db/src/paths.ts`
- Create: `packages/db/src/paths.test.ts`
- Modify: `packages/db/package.json` (add test file)
- Modify: `packages/db/src/client.ts` (use helpers)

**Interfaces:**
- Produces: `defaultDbFilePath(): string`, `resolveDatabaseFilePath(rawUrl?: string): string`, `stalePrismaCliDbPath(): string`, `ensureStorageLayout(): void`, `STORAGE_SUBDIRS` constant

- [x] Add path helpers and unit tests for relative → repo-root resolution
- [x] Point `client.ts` `resolveDatabaseUrl()` at `resolveDatabaseFilePath`
- [x] Run: `pnpm --filter @video-studio/db test`

---

### Task 2: SQLite WAL + local health + integrity

**Files:**
- Create: `packages/db/src/local-persistence.ts`
- Create: `packages/db/src/local-persistence.test.ts` (pure helpers where possible)
- Modify: `packages/db/src/index.ts`
- Modify: `packages/db/src/client.ts` (export configure helper)

**Interfaces:**
- Produces: `configureSqlitePragmas(client): Promise<void>`, `assertLocalPersistenceHealthy(opts?): Promise<LocalHealthReport>`, `checkAssetFileIntegrity(limit?): Promise<IntegrityIssue[]>`

- [ ] Implement WAL/`busy_timeout` (no-op on Vercel)
- [ ] Health: ensure dirs, DB exists/size, optional Prisma `SELECT 1`, warn on stale prisma path
- [ ] Integrity: sample Asset rows, flag missing files (warn only)
- [ ] Export from package index; run db tests

---

### Task 3: Backup script + doctor + gitignore/docs

**Files:**
- Create: `scripts/db-backup.mjs`
- Modify: `package.json` (`db:backup`)
- Modify: `scripts/doctor-env.ts`
- Modify: `.gitignore` (`storage/backups/`)
- Modify: `storage/README.md`, `.env.example` (short notes)

**Interfaces:**
- Produces: CLI `pnpm db:backup` → `storage/backups/dev-YYYYMMDD-HHMMSS.db`, keep last 5

- [ ] Implement backup + rotation
- [ ] Doctor: fail (or hard warn) on missing canonical DB; warn stale prisma DB; optional integrity sample
- [ ] Document backups in storage README

---

### Task 4: Wire startup + Vercel demo banner

**Files:**
- Create: `apps/web/src/instrumentation.ts`
- Modify: `apps/worker/src/index.ts`
- Create: `apps/web/src/components/DemoEphemeralBanner.tsx`
- Modify: `apps/web/src/app/layout.tsx`

**Interfaces:**
- Consumes: `assertLocalPersistenceHealthy`, `configureSqlitePragmas` from `@video-studio/db`

- [ ] Web `register()`: local only — configure pragmas + health (log errors; exit hard only if `LOCAL_PERSISTENCE_STRICT=1`)
- [ ] Worker: same before poll loop; exit 1 on hard failure
- [ ] Banner when `process.env.VERCEL` — Spanish copy: demo, changes not saved
- [ ] Run: `pnpm --filter @video-studio/db test` and `pnpm typecheck` (db + web if feasible)

---

## Done when

- Local path helpers tested
- `pnpm db:backup` works
- Doctor reports DB drift / missing files
- Worker/web call health
- Vercel shows demo banner
- Spec: `docs/superpowers/specs/2026-08-03-local-durable-storage-design.md`
