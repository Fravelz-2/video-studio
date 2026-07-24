# Conventions

## Language

- **Code, commits, docs:** English.
- **UI strings (personal):** Spanish allowed.

## Git

- Conventional Commits: `feat|fix|docs|refactor|chore|test|perf|ci|style(scope): message`
- Use `/auto-commit` skill: `git commit -F` message file; **no** Cursor co-author trailers.
- No force-push to `main`; no `--no-verify` unless explicitly requested.
- Do not commit `.env`, media binaries, Whisper weights, or `.next/`.

## TypeScript

- `strict: true`
- Prefer explicit return types on exported functions
- Zod at API/worker boundaries

## React

- Server Components by default; client only for timeline/preview/interactives
- Run `pnpm doctor` (react-doctor) before claiming UI work done
- Avoid premature `useMemo`/`useCallback` unless measured or required by deps

## Testing strategy

| Layer | Tool | What |
| --- | --- | --- |
| core mutators | Vitest | pure project transforms |
| media command builders | Vitest | snapshot FFmpeg args |
| API | Vitest + light fixtures | upload/job create |
| E2E (later) | Playwright | automate happy path |

## PR hygiene (when collaborating)

- One phase concern per PR when possible
- Update docs if interfaces change
- Link ADR when changing architecture
