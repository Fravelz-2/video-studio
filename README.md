# Video Studio

Hybrid web video editor — **automation first**, progressive timeline. Private monorepo.

## Quick start

```bash
pnpm install
cp .env.example .env
pnpm db:generate
pnpm db:push
pnpm dev      # http://localhost:3000 — CapCut-style studio
pnpm worker   # second terminal — FFmpeg/AI jobs
pnpm doctor
pnpm ci:check  # same checks as GitHub Actions (generate + typecheck + lint + build)
```

Requires **Node 22+**, **pnpm**, and **FFmpeg** on PATH.

Optional captions (P3+): `pip install -r apps/worker/python/requirements.txt`

## OpenVid assets (noncommercial)

Editor media under `apps/web/public/openvid/` (wallpapers, stickers, mockup models, FFmpeg WASM, HDRI) is ported from [OpenVid](https://openvid.dev) and licensed **PolyForm Noncommercial 1.0.0**. See [`docs/licenses/openvid-polyform-noncommercial.md`](docs/licenses/openvid-polyform-noncommercial.md). Commercial use requires replacing those assets.

Smoke test silence pipeline:

```bash
pnpm exec tsx scripts/smoke-p2.ts
```

## Docs

Product north star: [`docs/`](docs/README.md).

## Deploy

Production UI: [https://video-studio-nu.vercel.app](https://video-studio-nu.vercel.app)

Worker/FFmpeg **must** run locally (`pnpm worker`). Vercel only hosts the Next.js UI/API shell (uploads on Vercel need remote storage in a later phase — use local for media jobs).

## Security (local-first)

Trust boundary is the **host**. APIs (`/api/*`) are unauthenticated by design for a single-user local studio:

- Prefer binding the app to `127.0.0.1` (e.g. `next dev -H 127.0.0.1`).
- **Do not** expose the Next.js server or SQLite/`storage/` to the public Internet without a reverse proxy and authentication.
- Uploads are size-capped (`MAX_UPLOAD_BYTES`, default 500 MiB) and MIME-allowlisted; export/media paths reject `../` traversal.
- A future networked deploy should add something like `STUDIO_API_TOKEN` (Bearer) before opening ports.

## Packages

| Path | Package | Role |
| --- | --- | --- |
| `apps/web` | `@video-studio/web` | Next.js UI + API |
| `apps/worker` | `@video-studio/worker` | Job runner |
| `packages/core` | `@video-studio/core` | Types, presets, mutators |
| `packages/media` | `@video-studio/media` | FFmpeg wrappers |
| `packages/db` | `@video-studio/db` | Prisma + storage paths |

## Roadmap status

P0–P1 scaffold done. P2–P8 implemented in-repo (Automate pipelines, captions sidecar, short pack, timeline editor, polish steps, highlights, color/overlays). See [`docs/roadmap/phases.md`](docs/roadmap/phases.md).
