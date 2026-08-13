# ADR 0004 — Cloud Postgres, Auth, R2 user media

## Status

Accepted

## Context

v1 was local-first: SQLite, `STUDIO_API_TOKEN`, disk under `storage/`, Vercel `/tmp` demo. P9 SaaS needs durable multi-user cloud with Gratis/Pro (Pro flipped in DB, no Stripe).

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
