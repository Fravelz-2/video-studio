# Storage

Runtime media root (`STORAGE_ROOT`). Binaries are gitignored; folders kept via `.gitkeep`.

## Layout

| Path | Purpose |
| --- | --- |
| `uploads/{assetId}/` | Original uploads |
| `exports/{jobId}/` | Pipeline / export outputs (incl. `clip-N.*` flats + `clips/`) |
| `thumbs/{jobId}/` | Thumbnail images |
| `tmp/{jobId}/` | Intermediate FFmpeg files |
| `music/` | Optional bed tracks (`.mp3` / `.wav` / `.m4a` / `.aac`) for `bed-music` |
| `logs/` | `jobs.jsonl` and worker logs |
| `models/` | Local Whisper weights |
| `backups/` | `pnpm db:backup` → `pg_dump` SQL (keep last 5) |

## Persistence (local)

- Canonical DB: Postgres (`DATABASE_URL`, Docker `docker-compose.postgres.yml`).
- Schema sync: `pnpm db:push`
- Backup: `pnpm db:backup` → `storage/backups/pg-*.sql`
- Health: `pnpm doctor:env` (also runs on worker/web startup)
- Cloud: Supabase Postgres + R2 (`MEDIA_BACKEND=r2`) — see `docs/ops/cloud-accounts.md`.

## Automate tips

1. `POST /api/assets` writes to `uploads/`.
2. Worker probes with `@video-studio/media` `probeFile`.
3. Put at least one audio file in `music/` before enabling bed music in the UI (`pnpm doctor:env` checks this).
4. Multi-clip jobs write packs under `exports/{jobId}/clips/{n}/` and flat `clip-N.mp4` aliases for download.

See [docs/roadmap/phases.md](../docs/roadmap/phases.md) and [docs/automation/default-five.md](../docs/automation/default-five.md).
