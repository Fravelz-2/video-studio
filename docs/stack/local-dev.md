# Local development

## Requirements

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22.x | Matches author environment |
| pnpm | 9+ | `corepack enable` recommended |
| FFmpeg | 6+ with ffprobe | `ffmpeg -version` |
| Git | 2.x | |
| Python 3.10+ | Optional | Only if using faster-whisper sidecar |
| GitHub CLI `gh` | Optional | Private repo creation |

## First-time setup (isolated local)

Postgres + disk on your machine. Data is **not** shared with Vercel.

```bash
cd /path/to/WEB-Video-Studio
pnpm install
cp .env.example .env
# Set STUDIO_API_TOKEN and NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY (local only; never equal in Vercel prod)
docker compose -f docker-compose.postgres.yml up -d
pnpm db:generate
pnpm db:push
pnpm dev              # Next on 127.0.0.1:3000
pnpm worker           # second terminal
pnpm doctor:env       # automate env (loads .env); WHISPER_MODE=off for hermetic-only
pnpm smoke:hermetic   # talking-head + long-clips without ASR
pnpm test             # node:test suites
pnpm ci:check         # generate + typecheck + test + lint + build
```

## Local against production (same account / data)

Point `.env` at prod Firebase + Supabase + R2 (see [cloud accounts](../ops/cloud-accounts.md#local-against-production)). Omit `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY`, run **only** `pnpm dev`, and leave Automate jobs to Railway. Do not run `pnpm worker` against that DB unless Railway is paused and `WORKER_ALLOW_REMOTE_DB=1` is set.

## Directory expectations

- Media goes under `storage/` — never commit binaries.
- Empty dirs kept with `.gitkeep`.
- Docs are the product north star; code catches up phase by phase ([roadmap](../roadmap/phases.md)).

## Whisper / ASR (Automate)

Default: `WHISPER_MODE=local` uses `apps/worker/python/transcribe.py`.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r apps/worker/python/requirements.txt
# keep venv active when running `pnpm worker`, or set PYTHON_PATH to that python3
```

Packages: **faster-whisper** (ASR) + **opencv-python-headless** (face-aware `fit-vertical`).

- Missing faster-whisper → `transcribe` **fails** with an install hint (no fake captions).
- Missing opencv → vertical crop falls back to center (safe).
- Tests / smoke: `WHISPER_MODE=off` returns an empty transcript.
- Optional cloud later: document keys in `.env`; set `NEXT_PUBLIC_CLOUD_AI=1` to show the Automate privacy banner.

```bash
pnpm doctor:env          # FFmpeg + Whisper + face + music + fixture + R2 (loads .env)
pnpm doctor:env:strict   # same, but exit 1 if any warning remains
pnpm doctor              # react-doctor UI + doctor:env
pnpm smoke:hermetic      # talking-head + long-clips (WHISPER_MODE=off)
pnpm smoke:library       # R2 recursos list + buffer read
```

`doctor:env` exits **1** when FFmpeg is missing or when `WHISPER_MODE` is not `off` and faster-whisper cannot import (Automate ASR would fail). Soft warnings (opencv, bed music, empty R2) stay exit 0 unless `--strict`.

Bed music: drop `.mp3`/`.wav`/`.m4a` into `storage/music/` and enable the checkbox in Automate (ducking on by default).

## Verify FFmpeg

```bash
ffmpeg -hide_banner -version | head -n 1
ffprobe -hide_banner -version | head -n 1
```

## Common issues

| Symptom | Fix |
| --- | --- |
| Jobs stuck `queued` | Worker not running |
| API 401 on project list | Missing Bearer — set tokens in repo-root `.env` and restart `pnpm dev` |
| Preview images/video blank | `<img>`/`<video>` need `?token=` — use `mediaApiUrl()` / `withStudioMediaToken()` (auto after 2026-07-26 fix) |
| API 503 | `STUDIO_API_TOKEN` unset for Next (root `.env` is loaded via `apps/web/next.config.ts`) |
| Upload 413 | Raise `MAX_UPLOAD_BYTES` |
| Upload 400 content mismatch | File magic bytes do not match extension/MIME |
| Preview black | Codec not browser-playable — generate proxy (P5+) |
| Whisper slow | Use `small`/`base` model |
| Transcribe fails instantly | Install faster-whisper (see above) or `WHISPER_MODE=off` for empty tests |
| Smoke / app: `Asset` table missing | Prisma CLI resolved `file:./storage/dev.db` under `prisma/`; app uses repo-root `storage/dev.db`. Fix: `pnpm db:push:app` |
| `pnpm doctor:env` fails on Whisper | Expected when `WHISPER_MODE=local` without packages; install requirements or `WHISPER_MODE=off` for hermetic smokes |

## Editor / agent tooling

```bash
npx react-doctor@latest
npx react-doctor@latest install   # agent skill
```

Script alias: `pnpm doctor`.
