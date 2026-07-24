# Architecture overview

## Style

**Hybrid NLE + job worker.** The Next.js web app owns UX, project state, and light preview. A Node worker owns FFmpeg, ASR, and export. Both share types from `@video-studio/core` and a SQLite database (Prisma).

```text
┌─────────────────────────────────────────────────────────┐
│ apps/web (Next.js)                                      │
│  Automate UI · Edit UI · Upload API · Job status API    │
│  Zustand project store · TanStack Query · <video>+Canvas│
└─────────────┬───────────────────────────▲───────────────┘
              │ enqueue / read            │ artifacts meta
              ▼                           │
┌─────────────────────────────────────────────────────────┐
│ SQLite (Prisma)                                         │
│  Asset · Project · Job · JobStep · Transcript           │
└─────────────┬───────────────────────────────────────────┘
              │ poll pending jobs
              ▼
┌─────────────────────────────────────────────────────────┐
│ apps/worker                                             │
│  Pipeline runner · @video-studio/media (FFmpeg)         │
│  Whisper sidecar (optional) · writes storage/exports    │
└─────────────────────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────────────────────┐
│ storage/  uploads/  exports/  thumbs/  tmp/  logs/      │
└─────────────────────────────────────────────────────────┘
```

## Boundaries

| Layer | May do | Must not do |
| --- | --- | --- |
| React components | Render UI, dispatch store actions, call fetch | Spawn FFmpeg, read raw upload paths from browser FS APIs for export |
| Next route handlers | Validate upload, create rows, return signed/local URLs | Run multi-minute FFmpeg in the request |
| Worker | Run pipelines, update Job progress, write files | Serve HTTP UI |
| `packages/core` | Pure types + validators + pure project mutators | Node/fs or React imports |
| `packages/media` | FFmpeg/ffprobe command builders + runners | UI |

## Trust model (v1)

- Single-user local machine.
- Filesystem paths under repo `storage/` (gitignored media).
- Optional cloud API keys in `.env` (never committed).

## Scaling path (documented, not built)

SQLite job table → Redis/BullMQ; local disk → S3-compatible; single worker → N workers; personal → auth + multi-tenant.

## Related

- [hybrid-render.md](hybrid-render.md)
- [data-model.md](data-model.md)
- [interfaces.md](interfaces.md)
- ADR [0001](../adr/0001-hybrid-architecture.md), [0002](../adr/0002-sqlite-job-queue.md)
