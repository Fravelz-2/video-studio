# Tech stack

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Runtime

| Layer | Choice | Why |
| --- | --- | --- |
| App framework | **Next.js** (App Router) + TypeScript | API routes + React UI in one app; familiar DX |
| Styling | **Tailwind CSS** + hand-rolled studio primitives | Dense CapCut-style UI without a full design-system install |
| Client state | **Zustand** | Timeline/project store with undo |
| Server/async state | **`fetch` + `setInterval` polling** | Job/status polling (TanStack Query not installed) |
| DB | **Postgres + Prisma** (Supabase / Docker) | Durable multi-user; see ADR 0004 |
| Jobs | Node **worker** polling `Job` rows | ADR 0002 — Redis still later; Railway for cloud FFmpeg |
| Media | **FFmpeg / ffprobe** + R2 user media (`MEDIA_BACKEND`) | Library R2 separate from user bucket |
| ASR | **faster-whisper** sidecar (`WHISPER_MODE=local` \| `off`) | Local-first; cloud OpenAI path not wired yet |
| Auth (API) | **Supabase Google + machine Bearer** | `/api/*` proxy; Pro via `pnpm user:set-plan` |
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
DATABASE_URL="postgresql://…-pooler….neon.tech/neondb?sslmode=require"
STORAGE_ROOT="./storage"
MEDIA_BACKEND="r2"            # local | r2
LIBRARY_SOURCE="r2"
MAX_UPLOAD_BYTES="524288000"
NEXT_PUBLIC_SITE_URL="http://localhost:3000"
FFMPEG_PATH="ffmpeg"
FFPROBE_PATH="ffprobe"
WHISPER_MODE="local"          # local | off
STUDIO_API_TOKEN="…"          # n8n / machine token
# Omit NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY (Google cookie auth like Vercel)
# NEXT_PUBLIC_FIREBASE_* — Google auth (see .env.example)
```

## UI

- Studio dialogs/dropdowns are in-house primitives under `apps/web/src/components/editor/`.
- Icons live in `apps/web/src/components/icons` (no lucide-react dependency).
