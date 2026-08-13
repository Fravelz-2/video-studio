# ADR 0004 — Cloud Postgres, Auth, R2 user media

## Status

Accepted

## Context

v1 was local-first: SQLite, `STUDIO_API_TOKEN`, disk under `storage/`, Vercel `/tmp` demo. Durable multi-user cloud needs Postgres + Google accounts + Gratis/Pro. **Pro is not a paid product** — the programmer invites specific people and caps usage so DB/R2/worker do not start billing unexpectedly (no Stripe).

## Decision

- **Postgres** (Supabase) as the only Prisma provider. Local via Docker Postgres or `supabase start`.
- **Auth:** Supabase Google (email later) for humans; keep `STUDIO_API_TOKEN` as machine principal (n8n).
- **Tenancy:** `User.plan` (`free` | `pro`, default `free`) + `ownerId` on Project/Asset/Job/Template. Plan is read from DB every request (not JWT).
- **User media:** Cloudflare R2 bucket `video-studio-media` (private, presigned PUT/GET). Biblioteca de recursos stays on `video-studio-recursos`.
- **Worker:** Railway (Docker + FFmpeg + Whisper + scratch volume). Vercel stays UI/API only.
- **MEDIA_BACKEND:** `local` (dev disk) | `r2` (prod).

## Consequences

- SQLite `/tmp` Vercel bootstrap and `db:vercel-template` go away.
- Local `file:./storage/dev.db` no longer works; need Postgres + `pnpm db:push`.
- Upload in prod is direct-to-R2 (Vercel body limit).
- n8n keeps Bearer token against the system user (`plan=pro`).
- Job queue stays **Prisma poll** (this ADR does not introduce Redis). Worker concurrency is `WORKER_SLOTS` (default 3) further limited by `concurrentRenders` per owner plan.
- ADR [0002](0002-sqlite-job-queue.md) is superseded for the SQLite/single-job parts; the Job/JobStep table shape remains.
