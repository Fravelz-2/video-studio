# Cloud accounts Gratis / Pro — design

**Status:** approved (plan 2026-08-13)  
**Date:** 2026-08-13

## Goal

Video Studio usable in the cloud with Google accounts, durable Postgres, large per-account R2 storage, and two plans. Pro is granted by the operator in the database (no Stripe).

## Plans

| Limit | Gratis | Pro |
| --- | --- | --- |
| Storage (assets + export bytes) | 25 GiB | 1 TiB |
| Projects | 8 | unlimited |
| Concurrent `running` jobs | 1 | 3 |
| Source duration (ffprobe) | 20 min | 4 h |
| Max upload / file | 500 MiB | 2 GiB |

New accounts: `plan=free`. Operator:

```bash
pnpm user:set-plan --email you@gmail.com --plan pro
```

API limit errors: **403** `{ error, code: "plan_limit", plan, limit, current? }`.

Jobs over concurrent cap stay `queued` (do not fail). Duration over cap fails the job after probe.

## Auth

1. Supabase session cookie (UI, Google OAuth → `/auth/callback`).
2. `Authorization: Bearer ${STUDIO_API_TOKEN}` or `?token=` → system user `00000000-0000-0000-0000-000000000001` (`system@studio.local`, default `pro`).
3. If neither Supabase nor token is configured → 503.

UI in production does not ship `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY`. Local/n8n may still set it so `apiFetch` sends Bearer.

`GET /api/me` returns `{ user: { id, email, displayName, plan }, limits, usage }`.

## Data

- `User`: id (Supabase UUID or system id), email unique, displayName, plan, timestamps.
- `ownerId` + index on Project, Asset, Job, Template.
- `Asset.bytes` BigInt; `Asset.storageKey` optional R2 key.

## Media

- `MEDIA_BACKEND=local` → disk `storage/` (dev).
- `MEDIA_BACKEND=r2` → bucket `R2_MEDIA_BUCKET` (default `video-studio-media`).
- Keys: `{userId}/uploads/{assetId}/source.ext`, `{userId}/exports/{jobId}/…`.
- Sign: `POST /api/assets/sign` → client PUT → `POST /api/assets/complete`.
- Preview/download: signed GET or stream via existing `/api/media` and `/api/exports` (owner-scoped).

## Worker

Dockerfile (Node 22 + ffmpeg + python/faster-whisper). Railway volume ~100 GiB scratch. Up to `WORKER_SLOTS` (default 3) in-flight jobs. Claim skips owners at their concurrent cap.

## Non-goals

Stripe, Redis/BullMQ, proxy-540, OpenVid replacement, n8n in the cloud, orgs/SSO.
