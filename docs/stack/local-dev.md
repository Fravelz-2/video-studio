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

## Editor / agent tooling

```bash
npx react-doctor@latest
npx react-doctor@latest install   # agent skill
```

Script alias: `pnpm doctor`.
