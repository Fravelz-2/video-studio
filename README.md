# Video Studio

Hybrid web video editor — **automation first**, progressive timeline. Private monorepo.

## Quick start

```bash
pnpm install
cp .env.example .env
pnpm db:generate
pnpm db:push
pnpm db:backup   # optional snapshot → storage/backups/
pnpm dev      # http://localhost:3000 — CapCut-style studio
pnpm worker   # second terminal — FFmpeg/AI jobs
pnpm doctor
pnpm ci:check  # same checks as GitHub Actions (generate + typecheck + lint + build)
```

Requires **Node 22+**, **pnpm**, and **FFmpeg** on PATH.

Local data lives in `storage/` (`dev.db` + media). Cloud Vercel preview is ephemeral.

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

Editor media under `apps/web/public/openvid/` (wallpapers, stickers, mockup models, FFmpeg WASM, HDRI) is ported from [OpenVid](https://openvid.dev) and licensed **PolyForm Noncommercial 1.0.0**. See [`docs/licenses/openvid-polyform-noncommercial.md`](docs/licenses/openvid-polyform-noncommercial.md). Commercial use requires replacing those assets.

Smoke test silence pipeline:

```bash
pnpm exec tsx scripts/smoke-p2.ts
```

## Docs

Product north star: [`docs/`](docs/README.md).

**Agent docs** (API playbooks): [`/docs`](http://127.0.0.1:3000/docs) when the app is running — source [`apps/web/content/agents/`](apps/web/content/agents/), index [`llms.txt`](apps/web/public/llms.txt).

## Deploy

Production UI: [https://video-studio-nu.vercel.app](https://video-studio-nu.vercel.app)

Worker/FFmpeg **must** run locally (`pnpm worker`). Vercel only hosts the Next.js UI/API shell (uploads on Vercel need remote storage in a later phase — use local for media jobs).

## Security (local-first)

Trust boundary is the **host**. APIs (`/api/*`) require `Authorization: Bearer ${STUDIO_API_TOKEN}` (set the same value in `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` for the UI).

- Dev/start bind to `127.0.0.1` by default (`next dev -H 127.0.0.1`).
- **Do not** expose the Next.js server or SQLite/`storage/` to the public Internet without a reverse proxy and a strong token.
- Uploads are size-capped (`MAX_UPLOAD_BYTES`, default 500 MiB), MIME-allowlisted, and magic-byte checked; export/media paths reject `../` traversal.
- Missing `STUDIO_API_TOKEN` → `/api/*` returns 503; wrong/missing Bearer → 401.

## Packages

| Path | Package | Role |
| --- | --- | --- |
| `apps/web` | `@video-studio/web` | Next.js UI + API |
| `apps/worker` | `@video-studio/worker` | Job runner |
| `packages/core` | `@video-studio/core` | Types, presets, mutators |
| `packages/media` | `@video-studio/media` | FFmpeg wrappers |
| `packages/db` | `@video-studio/db` | Prisma + storage paths |

## Roadmap status

P0–P1 scaffold done. **MVP Automate (P2–P4)** and timeline editor (P5–P7) are in-repo and usable locally with `pnpm worker`.

- **P2–P4:** upload → silence / captions / vertical / thumbnail pack (Talking Head → Short).
- **P5–P7:** NLE timeline, auto-zoom / bed music / noise reduce, highlights + clip-batch + copywriting.
- **P8 (partial):** basic look color (brightness/contrast/saturation) and overlays/mockups — **not** generative B-roll AI.
- **P9+:** proxies, Redis queue, auth/SaaS — not started (local-first v1).

Home `/` is Automate-first (dropzone + presets); full editor lives at `/edit/[id]`. See [`docs/roadmap/phases.md`](docs/roadmap/phases.md) and [`docs/roadmap/desired-automation-features.md`](docs/roadmap/desired-automation-features.md).

