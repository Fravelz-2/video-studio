# Video Studio

Hybrid web video editor — **automation first**, progressive timeline. Private monorepo.

## Quick start

```bash
pnpm install
cp .env.example .env
# Fill DATABASE_URL (Neon), R2_*, NEXT_PUBLIC_FIREBASE_* — same values as Vercel
pnpm db:generate
pnpm db:push
pnpm db:backup   # pg_dump → storage/backups/
pnpm dev      # http://localhost:3000 — Automate-first Studio (`/` → IA / Procesar)
# Do NOT run `pnpm worker` against Neon while Railway is up
pnpm doctor
pnpm ci:check  # same checks as GitHub Actions (generate + typecheck + lint + build)
```

Requires **Node 22+**, **pnpm**, and **FFmpeg** on PATH.

Local ↔ prod parity: Neon Postgres + Firebase Auth + R2 (`MEDIA_BACKEND=r2`) — see [`docs/ops/cloud-accounts.md`](docs/ops/cloud-accounts.md). UI uploads use `sign` → PUT → `complete` when `MEDIA_BACKEND=r2`.

Optional captions (P3+): `pip install -r apps/worker/python/requirements.txt`
(faster-whisper + opencv for face-aware vertical crop).

Smoke Automate A (Talking Head) and C (long → clips):

```bash
pnpm smoke:talking-head
SMOKE_ASR=1 pnpm smoke:talking-head:asr   # requires faster-whisper
pnpm smoke:long-clips
```

Product focus (invest vs freeze): [`docs/roadmap/product-focus.md`](docs/roadmap/product-focus.md).

Shared recursos library (**R2-only** in the editor; local folder is sync source only):

```bash
# Browse in editor → Medios → Recursos (reads Cloudflare R2)
pnpm sync:recursos   # upload ~/Videos/recursos → R2_BUCKET (needs R2_* in .env)
pnpm smoke:library
```

Portfolio screenshots (Playwright → `apps/web/screenshots/*.png`; needs `.env` tokens + DB):

```bash
pnpm screenshots:portfolio
```


See [`docs/superpowers/specs/2026-07-26-recursos-library-design.md`](docs/superpowers/specs/2026-07-26-recursos-library-design.md).

Env doctor (FFmpeg, Whisper, face, music):

```bash
pnpm doctor:env
```

## OpenVid assets (noncommercial)

Editor media under `apps/web/public/openvid/` (wallpapers, stickers, mockup models, FFmpeg WASM, HDRI) is ported from [OpenVid](https://openvid.dev) and licensed **PolyForm Noncommercial 1.0.0**. See [`apps/web/public/openvid/NOTICE`](apps/web/public/openvid/NOTICE) and [`docs/licenses/openvid-polyform-noncommercial.md`](docs/licenses/openvid-polyform-noncommercial.md). Personal / non-sale use only; inviting someone to Pro is not a commercial sublicense. Commercial redistribution requires replacing those assets.

Smoke test silence pipeline:

```bash
pnpm exec tsx scripts/smoke-p2.ts
```

## Docs

Product north star: [`docs/`](docs/README.md).

**Agent docs** (API playbooks): [`/docs`](http://127.0.0.1:3000/docs) when the app is running — source [`apps/web/content/agents/`](apps/web/content/agents/), index [`llms.txt`](apps/web/public/llms.txt).

**MCP** (Cursor / Claude / Codex): `pnpm mcp` (stdio) or `pnpm mcp:http` — see [`docs/ops/mcp.md`](docs/ops/mcp.md). n8n stays on HTTP.

## Deploy

Production UI: [https://video-studio-nu.vercel.app](https://video-studio-nu.vercel.app)

Worker/FFmpeg: Railway (`apps/worker/Dockerfile`) or `pnpm worker` locally. Vercel is UI/API only; prod uploads go direct to R2 (`POST /api/assets/sign`).

Accounts: Google (Supabase) → Gratis. **Pro is not for sale** — invite specific people and cap cloud cost with `pnpm user:set-plan --email … --plan pro`.

## Security

APIs (`/api/*`) require a **Supabase session** or `Authorization: Bearer ${STUDIO_API_TOKEN}` (n8n / local). Do not set `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` in Vercel production.

- Dev/start bind to `127.0.0.1` by default (`next dev -H 127.0.0.1`).
- Uploads are size-capped and MIME/magic-byte checked; export/media paths reject `../`.
- Missing all auth config → 503; bad session/token → 401; plan limits → 403 `plan_limit`.

## Packages

| Path | Package | Role |
| --- | --- | --- |
| `apps/web` | `@video-studio/web` | Next.js UI + API |
| `apps/worker` | `@video-studio/worker` | Job runner |
| `apps/mcp` | `@video-studio/mcp` | MCP stdio + localhost HTTP (wraps `/api/*`) |
| `apps/linux-studio` | Qt 6 + Rust | Desktop offline (Automate A/C, sin worker HTTP) |
| `packages/core` | `@video-studio/core` | Types, presets, mutators |
| `packages/media` | `@video-studio/media` | FFmpeg wrappers |
| `packages/db` | `@video-studio/db` | Prisma + storage paths |

## Roadmap status

P0–P1 scaffold done. **MVP Automate (P2–P4)** and timeline editor (P5–P7) are in-repo and usable locally with `pnpm worker`.

- **P2–P4:** upload → silence / captions / vertical / thumbnail pack (Talking Head → Short).
- **P5–P7:** NLE timeline, auto-zoom / bed music / noise reduce, highlights + clip-batch + copywriting.
- **P8 (partial):** basic look color (brightness/contrast/saturation) and overlays/mockups — **not** generative B-roll AI.
- **P9 (partial):** Postgres + Google accounts + Gratis/Pro (invite + cost caps, not Stripe) + R2 user media + Railway worker. Redis/proxies still later.

Home `/` is Automate-first (Studio `homeMode` / módulo IA + dropzone); full editor lives at `/edit/[id]`. See [`docs/roadmap/phases.md`](docs/roadmap/phases.md) and [`docs/roadmap/desired-automation-features.md`](docs/roadmap/desired-automation-features.md).

**Linux desktop (offline):** [`apps/linux-studio`](apps/linux-studio) — Qt 6 + Rust engine, no Next.js worker. Build/install: [`docs/stack/linux-native.md`](docs/stack/linux-native.md). `./scripts/doctor.sh` + `./scripts/smoke-talking-head.sh` / `smoke-long-clips.sh`.

