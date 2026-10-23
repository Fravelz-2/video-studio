# Cloud accounts Gratis / Pro — implementation plan

> **For agentic workers:** Use this alongside the design spec. Phases are shippable.

**Goal:** Postgres + Google/session auth + ownerId + Gratis/Pro quotas + R2 user media + Railway worker + account UI.

**Architecture:** Next (Vercel) + Supabase Auth/Postgres + R2 media + Railway FFmpeg worker. Machine token remains for n8n.

**Tech stack:** Prisma postgresql, `@supabase/ssr`, `@aws-sdk/s3-request-presigner`, Docker worker.

## Global Constraints

- Plans: free 25 GiB / 8 projects / 1 render / 20 min / 500 MiB upload; pro 1 TiB / unlimited projects / 3 renders / 4 h / 2 GiB upload.
- Pro via DB only (`pnpm user:set-plan`). No Stripe.
- 403 `code: "plan_limit"` for quota denials.
- System user id `00000000-0000-0000-0000-000000000001`.
- Do not commit secrets. Spanish UI copy.

## Phases

1. `packages/core` plan limits + tests; Prisma postgres + User/ownerId; db client/health; docker-compose postgres; ensureSystemUser; auth proxy (token + supabase); owner filters on APIs; `/api/me`.
2. Quota asserts on create project / sign-upload / complete / job enqueue; worker duration + concurrent claim.
3. Extract R2 helper; user-media presign; `MEDIA_BACKEND`; asset sign/complete routes; media/export signed or streamed; worker hydrate/upload.
4. Login + AuthGate; profile badge/meter; `pnpm user:set-plan`; Dockerfile; ops doc; drop ephemeral banner when `DATABASE_URL` is postgres; agent auth.md + README.

Verify: `pnpm --filter @video-studio/core test` (plan-limits), `pnpm --filter @video-studio/db test`, `pnpm --filter @video-studio/web test`, `pnpm typecheck`.
