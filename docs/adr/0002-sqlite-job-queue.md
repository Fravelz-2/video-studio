# ADR 0002 — SQLite job queue

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Status

**Superseded by [0004](0004-cloud-postgres-auth-r2.md).** Job / JobStep polling remains; the database is Postgres, not SQLite. Concurrency is `WORKER_SLOTS` capped per owner plan, not a single global running job. Redis/BullMQ is still later.

## Context

Jobs (probe, pipelines, export) need durable queuing. Redis/BullMQ is industry standard but adds Docker/ops for a single-user local app.

## Decision

v1 uses **SQLite `Job` / `JobStep` tables** polled by `apps/worker` (FIFO, single active job).

## Consequences

- Simple backup (copy db + storage folder).
- Limited multi-worker scaling until a later ADR introduces Redis.
- Polling interval ~1s is fine for personal workloads.
- Need careful transaction updates for status transitions.
