# Storage

Runtime media root (`STORAGE_ROOT`). Binaries are gitignored; folders kept via `.gitkeep`.

## Layout

| Path | Purpose |
| --- | --- |
| `uploads/{assetId}/` | Original uploads (P2) |
| `exports/{jobId}/` | Pipeline / export outputs |
| `thumbs/{jobId}/` | Thumbnail images |
| `tmp/{jobId}/` | Intermediate FFmpeg files |
| `logs/` | `jobs.jsonl` and worker logs |
| `models/` | Local Whisper weights |
| `dev.db` | SQLite (Prisma, P2+) |

## P2 next steps

1. `POST /api/assets` writes to `uploads/`.
2. Worker probes with `@video-studio/media` `probeFile`.
3. `silence-cut` step uses `buildSilenceCutArgs` → export under `exports/`.

See [docs/roadmap/phases.md](../docs/roadmap/phases.md) and [docs/automation/default-five.md](../docs/automation/default-five.md).
