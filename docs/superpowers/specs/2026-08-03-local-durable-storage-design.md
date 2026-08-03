# Local durable storage (SQLite + `storage/`) — design

**Status:** approved  
**Date:** 2026-08-03

## Problem

Local editing is the real product, but persistence is fragile: Prisma path drift (`prisma/storage/dev.db` vs `storage/dev.db`), opaque startup failures, no backups, and DB↔file desync break the UI. The Vercel deploy is intentionally ephemeral (`/tmp`), which confuses people who think cloud edits are saved.

## Goal

Make **local** the durable source of truth without introducing Postgres/Turso or other heavy infra. Keep Vercel as a **demo preview** and make that obvious.

## Non-goals

- Durable multi-user cloud DB
- Migrating projects to folder-as-source-of-truth (Approach 2)
- Automatic cloud backups to R2
- Changing the Vercel `/tmp` model

## Approach

1. **Canonical DB path** — resolve SQLite to `REPO_ROOT/storage/dev.db` (or absolute `DATABASE_URL`); warn if stale `prisma/storage/dev.db` exists.
2. **Startup health** — worker calls a shared check: storage layout, DB readable, basic Prisma query; fail with actionable messages (`pnpm db:push:app`). Web skips instrumentation (Edge/webpack cannot load Node `dotenv`/`path` from `@video-studio/db`).
3. **SQLite hardening** — enable `WAL` + `busy_timeout` after connect (local only).
4. **Local backups** — `pnpm db:backup` copies `dev.db` into `storage/backups/` with rotation (keep 5).
5. **Integrity report** — `doctor:env` (and health) report assets whose `storagePath` files are missing; do not auto-delete.
6. **Vercel demo banner** — when `VERCEL` is set, show a clear “Demo: changes are not saved” notice.

## Success criteria

- One local DB path; doctor/`db:push:app` agree.
- Startup failures explain how to fix, not opaque 500s.
- Operator can restore from a recent backup file.
- Cloud preview is visibly non-durable.

## Out of scope follow-ups

Turso/Postgres, Approach 2 project folders, R2 media for user uploads.
