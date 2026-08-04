# Tech stack

## Runtime

| Layer | Choice | Why |
| --- | --- | --- |
| App framework | **Next.js** (App Router) + TypeScript | API routes + React UI in one app; familiar DX |
| Styling | **Tailwind CSS** + hand-rolled studio primitives | Dense CapCut-style UI without a full design-system install |
| Client state | **Zustand** | Timeline/project store with undo |
| Server/async state | **`fetch` + `setInterval` polling** | Job/status polling (TanStack Query not installed) |
| DB | **SQLite + Prisma** | Zero-ops local persistence |
| Jobs | Node **worker** polling `Job` rows | ADR 0002 — no Redis in v1 |
| Media | **FFmpeg / ffprobe** CLI via `@video-studio/media` | Industry default filters |
| ASR | **faster-whisper** sidecar (`WHISPER_MODE=local` \| `off`) | Local-first; cloud OpenAI path not wired yet |
| Auth (API) | **Bearer `STUDIO_API_TOKEN`** | Middleware on `/api/*`; UI uses `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` |
| Quality | **react-doctor**, ESLint, `tsc`, `node:test` | Catch React footguns + unit tests |
| Package manager | **pnpm** workspaces | Strict monorepo linking |

## Packages

| Package | Role |
| --- | --- |
| `apps/web` | Next UI + Route Handlers |
| `apps/worker` | Job consumer + pipeline steps |
| `packages/core` | Types, mutators, preset definitions, Zod schemas |
| `packages/media` | FFmpeg wrappers |
| `packages/db` | Prisma client + storage path helpers |

## Explicit non-choices (v1)

| Tech | Reason deferred |
| --- | --- |
| Remotion | Great for programmatic motion; not the core NLE path |
| Redis / BullMQ | Add when multi-worker needed |
| WebCodecs-only editor | Useful later for proxies; baseline is `<video>` + Canvas |
| Electron | Web + local worker is enough on the same machine |
| TanStack Query / shadcn / lucide / Prettier / Vitest | Documented historically as aspirational; not installed — use Zustand polling, studio components, `node:test` |

## Environment variables

```bash
DATABASE_URL="file:./storage/dev.db"
STORAGE_ROOT="./storage"
MAX_UPLOAD_BYTES="524288000"
NEXT_PUBLIC_SITE_URL="http://localhost:3000"
FFMPEG_PATH="ffmpeg"
FFPROBE_PATH="ffprobe"
WHISPER_MODE="local"          # local | off
OPENAI_API_KEY=""             # reserved; not used yet
REACT_DOCTOR_TELEMETRY=0
STUDIO_API_TOKEN="…"          # required for /api/*
NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY="…"  # same value for browser apiFetch
```

## UI

- Studio dialogs/dropdowns are in-house primitives under `apps/web/src/components/editor/`.
- Icons live in `apps/web/src/components/icons` (no lucide-react dependency).
