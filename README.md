# Video Studio

Hybrid web video editor — **automation first**, progressive timeline. Private monorepo.

## Quick start

```bash
pnpm install
cp .env.example .env
pnpm dev      # http://localhost:3000 — Automate stub
pnpm worker   # job poller (stub until P2)
pnpm doctor   # react-doctor on apps/web
```

Requires **Node 22+**, **pnpm**, and **FFmpeg** on PATH for media work (P2+).

## Docs

Product north star and architecture live in [`docs/`](docs/README.md). Start there before adding features.

## Deploy

Production (UI only — worker/FFmpeg runs locally): [https://video-studio-nu.vercel.app](https://video-studio-nu.vercel.app)

Vercel project root directory: `apps/web` (monorepo install/build from repo root).

## Packages

| Path | Package | Role |
| --- | --- | --- |
| `apps/web` | `@video-studio/web` | Next.js UI + API routes |
| `apps/worker` | `@video-studio/worker` | FFmpeg / AI job runner |
| `packages/core` | `@video-studio/core` | Types, presets, mutators |
| `packages/media` | `@video-studio/media` | FFmpeg wrappers |

## Roadmap

See [docs/roadmap/phases.md](docs/roadmap/phases.md). Current scaffold = **P1**.
