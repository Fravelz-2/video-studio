# ADR 0002 — SQLite job queue

## Status

**Accepted** (reinstated). ADR [0004](0004-cloud-postgres-auth-r2.md) is superseded.

## Context

Jobs need durable queuing without Redis for a single-user local app.

## Decision

SQLite `Job` / `JobStep` tables polled by `apps/worker`. Concurrency: `WORKER_SLOTS` (default 3).

## Consequences

- Backup: `pnpm db:backup`
- Vercel is ephemeral demo (`/tmp` + banner)
