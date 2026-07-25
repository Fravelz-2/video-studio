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

## First-time setup (after scaffold)

```bash
cd /home/fravelz/video-studio
pnpm install
cp .env.example .env
pnpm db:push          # when Prisma lands
pnpm dev              # Next on :3000
pnpm worker           # second terminal
pnpm doctor           # react-doctor
```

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
# keep venv active when running `pnpm worker`, or point PATH to that python3
```

- Missing faster-whisper → `transcribe` **fails** with an install hint (no fake captions).
- Tests only: `WHISPER_MODE=off` returns an empty transcript.
- Optional cloud later: document keys in `.env`; set `NEXT_PUBLIC_CLOUD_AI=1` to show the Automate privacy banner.

## Verify FFmpeg

```bash
ffmpeg -hide_banner -version | head -n 1
ffprobe -hide_banner -version | head -n 1
```

## Common issues

| Symptom | Fix |
| --- | --- |
| Jobs stuck `queued` | Worker not running |
| Upload 413 | Raise body size in Next config / proxy |
| Preview black | Codec not browser-playable — generate proxy (P5+) |
| Whisper slow | Use `small`/`base` model; or set `WHISPER_MODE=openai` |
| Transcribe fails instantly | Install faster-whisper (see above) or `WHISPER_MODE=off` for empty tests |

## Editor / agent tooling

```bash
npx react-doctor@latest
npx react-doctor@latest install   # agent skill
```

Script alias: `pnpm doctor`.
