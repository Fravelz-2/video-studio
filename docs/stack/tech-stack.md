# Tech stack

## Runtime

| Layer | Choice | Why |
| --- | --- | --- |
| App framework | **Next.js** (App Router) + TypeScript | API routes + React UI in one app; familiar DX |
| Styling | **Tailwind CSS** + shadcn-style primitives | Fast dense UI without inventing a design system |
| Client state | **Zustand** | Timeline/project store with simple middleware (undo) |
| Server/async state | **TanStack Query** | Job polling, asset lists |
| DB | **SQLite + Prisma** | Zero-ops local persistence |
| Jobs | Node **worker** polling `Job` rows | ADR 0002 — no Redis in v1 |
| Media | **FFmpeg / ffprobe** CLI via `@video-studio/media` | Industry default filters |
| ASR | **faster-whisper** or **whisper.cpp** sidecar; optional OpenAI Whisper API | Local-first + cloud escape hatch |
| Quality | **react-doctor**, ESLint, Prettier, `tsc` | Catch React footguns early |
| Package manager | **pnpm** workspaces | Strict monorepo linking |

## Packages (planned)

| Package | Role |
| --- | --- |
| `apps/web` | Next UI + Route Handlers |
| `apps/worker` | Job consumer + pipeline steps |
| `packages/core` | Types, mutators, preset definitions |
| `packages/media` | FFmpeg wrappers |

## Explicit non-choices (v1)

| Tech | Reason deferred |
| --- | --- |
| Remotion | Great for programmatic motion; not the core NLE path |
| Redis / BullMQ | Add when multi-worker needed |
| WebCodecs-only editor | Useful later for proxies; baseline is `<video>` + Canvas |
| Electron | Web + local worker is enough on the same machine |

## Environment variables

```bash
DATABASE_URL="file:../../storage/dev.db"
STORAGE_ROOT="./storage"
FFMPEG_PATH="ffmpeg"
FFPROBE_PATH="ffprobe"
WHISPER_MODE="local"          # local | openai | off
OPENAI_API_KEY=""             # optional
REACT_DOCTOR_TELEMETRY=0
```

## UI libraries

- Radix primitives via shadcn patterns (Button, Dialog, Dropdown, Progress).
- `lucide-react` icons.
- No Inter/Roboto default marketing aesthetic on Automate home — utilitarian tool chrome (see product vision).
