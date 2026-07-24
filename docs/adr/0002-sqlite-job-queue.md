# ADR 0002 — SQLite job queue

## Status

Accepted

## Context

Jobs (probe, pipelines, export) need durable queuing. Redis/BullMQ is industry standard but adds Docker/ops for a single-user local app.

## Decision

v1 uses **SQLite `Job` / `JobStep` tables** polled by `apps/worker` (FIFO, single active job).

## Consequences

- Simple backup (copy db + storage folder).
- Limited multi-worker scaling until a later ADR introduces Redis.
- Polling interval ~1s is fine for personal workloads.
- Need careful transaction updates for status transitions.
