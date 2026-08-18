# Cloud accounts (Gratis / Pro)

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Durable cloud mode: **Neon** Postgres + Firebase Google Auth + R2 user media (+ optional Railway worker).

**Pro is not for sale.** It is an invite flag (`pnpm user:set-plan`) so specific people get higher quotas, and so storage/render caps contain Postgres, R2, and Railway cost. No Stripe. New Google accounts default to Gratis. Queue cap: Gratis 3 / Pro 20 jobs queued+running.

## Default: local ↔ production parity

Local Next uses the **same** Neon DB, R2 buckets, and Firebase project as Vercel. No Docker required.

```bash
# .env — see .env.example (parity block)
# DATABASE_URL = Neon pooled URL (same as Vercel)
# MEDIA_BACKEND=r2  LIBRARY_SOURCE=r2  R2_*  NEXT_PUBLIC_FIREBASE_*
# Omit NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY
pnpm dev
# Do NOT run `pnpm worker` while Railway is claiming jobs on this DB
```

Machine token (`STUDIO_API_TOKEN`) maps to the system user (`system@studio.local`, default **Pro**) so n8n and token mode are not capped like Gratis.

## Supabase Auth (legacy notes)

Prefer **Firebase** for Google login (current Vercel setup). Supabase Auth env below is optional/legacy if you ever switch providers.

1. Create project `video-studio` (do not reuse other apps).
2. Auth → Providers → Google.
3. Redirect URLs: `http://localhost:3000/auth/callback` and `https://<vercel-domain>/auth/callback`.
4. Env (web + worker):

```bash
# Legacy Auth-only example (DB is Neon, not Supabase):
NEXT_PUBLIC_SUPABASE_URL="https://<ref>.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="…"
SUPABASE_SERVICE_ROLE_KEY="…"   # server-only, optional for admin scripts
```

Prisma uses Neon `DATABASE_URL` (pooled). Set `DIRECT_URL` only if you add migration tooling that needs a non-pooler endpoint.

## Promote to Pro (invite / cost control)

```bash
pnpm user:set-plan --email user@gmail.com --plan pro
pnpm user:set-plan --email user@gmail.com --plan free
```

Plan is read from Postgres on every API request (no JWT claim). Takes effect immediately. Use Pro only for people you intend to give extra headroom; keep everyone else on Gratis if cloud bills start to matter.

## R2 user media

Separate bucket from recursos:

```bash
MEDIA_BACKEND="r2"
R2_ACCOUNT_ID="…"
R2_ACCESS_KEY_ID="…"
R2_SECRET_ACCESS_KEY="…"
R2_ENDPOINT="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"
R2_BUCKET="video-studio-recursos"          # library
R2_MEDIA_BUCKET="video-studio-media"       # private user uploads/exports
```

CORS on `video-studio-media`: PUT/GET from `http://localhost:3000` and the Vercel origin.

## Railway worker

Build `apps/worker/Dockerfile` (context: monorepo root). Attach ~100 GiB volume to `STORAGE_ROOT`. Same `DATABASE_URL` + R2 env. `WORKER_SLOTS=3`. `WHISPER_MODE=local`.

## Vercel

Set all web env vars (Postgres, Firebase, R2, `MEDIA_BACKEND=r2`, `STUDIO_API_TOKEN` for n8n, `NEXT_PUBLIC_SITE_URL`). Do **not** set `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` in production (cookies only). Timeline filmstrips and FFmpeg posters return **501** (`VERCEL`); generate them locally or via the worker.

## Local against production (detail)

This is the **default** profile (see above). Google login yields the same `User.id`, plan, projects, media, and library as Vercel.

| Do | Don't |
| --- | --- |
| Login with Google | Set `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` (UI would act as `system@studio.local` Pro) |
| Let **Railway** process Automate jobs (if deployed) | Run a second local worker against prod DB (dual claim) |
| Use local Next for UI + FFmpeg filmstrips/posters | Import huge library clips casually (each import copies into user media quota) |

To test **worker** code against prod: pause Railway, then `WORKER_ALLOW_REMOTE_DB=1 pnpm worker`.

CORS: allow GET from `http://localhost:3000` on both `video-studio-media` and `video-studio-recursos` (library thumbs use short-lived signed redirects).

Status bar shows **Conectado a producción** when `MEDIA_BACKEND=r2` and `DATABASE_URL` is remote. `pnpm doctor:env` warns on publishable key + remote DB.

### Soft-DB (default on for local↔prod)

When cloud parity is active, **soft-DB** reduces Postgres chatter:

- Principal cache (always, including Vercel): skip redundant `user` upserts for 60s
- Autosave debounce **2.5s** (vs 800ms)
- Job poll backoff **1.2 → 2 → 3 → 5s**
- StatusBar uses lightweight `/api/projects/:id/job-hints` every **60s** (vs fat GET every 30s)

Force off: `SOFT_DB=0`. Force on: `SOFT_DB=1`.
