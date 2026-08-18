# Architecture overview

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Style

**Hybrid NLE + job worker.** The Next.js web app owns UX, project state, and light preview. A Node worker owns FFmpeg, ASR, and export. Both share types from `@video-studio/core` and **Postgres** (Prisma). Auth is Supabase Google or `STUDIO_API_TOKEN`; user media is local disk or R2.

```text
┌─────────────────────────────────────────────────────────┐
│ apps/web (Next.js)                                      │
│  Automate UI · Edit UI · Upload API · Job status API    │
│  Zustand project store · fetch+poll · <video>+Canvas   │
└─────────────┬───────────────────────────▲───────────────┘
              │ enqueue / read            │ artifacts meta
              ▼                           │
┌─────────────────────────────────────────────────────────┐
│ Postgres (Prisma)                                       │
│  User · Asset · Project · Job · JobStep · Transcript    │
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

## Trust model

- App-level tenancy via `ownerId` + session/token (no Postgres RLS yet).
- Local: filesystem under repo `storage/` (gitignored media). Cloud: R2 user bucket.
- Gratis/Pro is an invite + cost cap (`pnpm user:set-plan`), not a paid product.

## Scaling path (partially built)

Postgres job table + `WORKER_SLOTS` per owner plan. Still later: Redis/BullMQ, proxies, RLS.

## Related

- [hybrid-render.md](hybrid-render.md)
- [data-model.md](data-model.md)
- [interfaces.md](interfaces.md)
- ADR [0001](../adr/0001-hybrid-architecture.md), [0002](../adr/0002-sqlite-job-queue.md)
