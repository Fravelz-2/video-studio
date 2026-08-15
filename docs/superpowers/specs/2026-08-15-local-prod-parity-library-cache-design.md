# Local↔prod parity + library cache

**Status:** accepted  
**Date:** 2026-08-15

## Goal

Develop on localhost with the **same** Google account, Postgres rows, R2 media, and recursos library as production, without burning R2/Vercel on every Recursos browse.

## Decisions

1. **Parity profile** — local Next uses prod Firebase + Supabase `DATABASE_URL` + `MEDIA_BACKEND=r2` + `LIBRARY_SOURCE=r2`. No `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` (cookie auth like Vercel).
2. **Worker** — default: do not run local worker against remote DB (`WORKER_ALLOW_REMOTE_DB=1` required). Railway owns job claims.
3. **Library list** — in-process TTL cache (~90s); `Cache-Control: private, max-age=60`; `?refresh=1` bypass; `X-Library-Cache: hit|miss`.
4. **Library file** — R2: authenticated route redirects 302 to short-lived signed GET; local source still streams. UI keeps library JSON across Medios tab switches.

## Non-goals

- Public CDN for recursos
- Redis / multi-instance rate limits
- Separate staging environment
- Zero-copy library import (import still copies into user media and counts quota)

## Risks

- Local writes mutate production data and quotas.
- Dual workers without the guard cause racey job claims.
