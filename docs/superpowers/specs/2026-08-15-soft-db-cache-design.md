# Soft-DB cache (protect Postgres)

**Status:** accepted  
**Date:** 2026-08-15

## Goal

When developing against production Postgres (local↔prod), cut query volume without Redis: principal cache, slower autosave, job poll backoff, lightweight StatusBar hints.

## Decisions

1. **Principal cache (always)** — in-process TTL 60s; `findUnique` + skip write when unchanged; `setUserPlan` invalidates.
2. **softDb** — on when `isCloudParityEnv()`; `SOFT_DB=0` forces off, `SOFT_DB=1` forces on. Exposed via `/api/env-status`.
3. Soft values: autosave 2500ms; job poll 1.2→2→3→5s; StatusBar 60s via `GET .../job-hints`.
4. Client `/api/me` module cache 60s (120s soft).

## Non-goals

- Redis / multi-instance shared cache
- Offline-only editor (no autosave)
- Changing library import / quota aggregates
