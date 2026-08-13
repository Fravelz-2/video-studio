# Cloud accounts (Gratis / Pro)

Durable cloud mode: Supabase Postgres + Google Auth + R2 user media + Railway worker.

**Pro is not for sale.** It is an invite flag (`pnpm user:set-plan`) so specific people get higher quotas, and so storage/render caps contain Postgres, R2, and Railway cost. No Stripe. New Google accounts default to Gratis. Queue cap: Gratis 3 / Pro 20 jobs queued+running.

## Local Postgres

```bash
docker compose -f docker-compose.postgres.yml up -d
# .env
DATABASE_URL="postgresql://studio:studio@127.0.0.1:5432/video_studio"
MEDIA_BACKEND="local"
STUDIO_API_TOKEN="…"
pnpm db:generate
pnpm db:push
pnpm dev
pnpm worker
```

Machine token maps to the system user (`system@studio.local`, default **Pro**) so n8n and local token mode are not capped like Gratis.

## Supabase (Google)

1. Create project `video-studio` (do not reuse other apps).
2. Auth → Providers → Google.
3. Redirect URLs: `http://localhost:3000/auth/callback` and `https://<vercel-domain>/auth/callback`.
4. Env (web + worker):

```bash
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-….pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres.<ref>:<password>@aws-0-….pooler.supabase.com:5432/postgres"
NEXT_PUBLIC_SUPABASE_URL="https://<ref>.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="…"
SUPABASE_SERVICE_ROLE_KEY="…"   # server-only, optional for admin scripts
```

Prisma uses `DATABASE_URL`. Prefer session/transaction pooler for the app; `db push` / migrations can use `DIRECT_URL` if you set it in the schema later.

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

Set all web env vars (Postgres, Supabase, R2, `MEDIA_BACKEND=r2`, `STUDIO_API_TOKEN` for n8n, `NEXT_PUBLIC_SITE_URL`). Do **not** set `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` in production (cookies only). Timeline filmstrips and FFmpeg posters return **501** (`VERCEL`); generate them locally or via the worker.
