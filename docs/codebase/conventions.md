# Conventions

## Language

- **Code, commits, docs:** English.
- **UI strings (personal):** Spanish allowed.

## Git

- **`main`**: frozen web stack (`apps/web`); no further web work unless explicitly requested.
- **`feat/linux-native-studio`**: native Qt studio only (`apps/linux-studio`). The web tree is not on this branch; do not re-add it.
- Conventional Commits: `feat|fix|docs|refactor|chore|test|perf|ci|style(scope): message`
- Use `/auto-commit` skill: `git commit -F` message file; **no** Cursor co-author trailers.
- No force-push to `main`; no `--no-verify` unless explicitly requested.
- Do not commit `.env`, media binaries, or Whisper weights.

## TypeScript / Next.js

These conventions apply to the web stack on `main`. This branch has no TypeScript app.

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
| core (schemas, mutators, keyframes) | `node:test` + tsx | pure transforms + Zod |
| media helpers | `node:test` + tsx | FFmpeg escape / builders |
| API | (manual / future) | upload/job create |
| mcp (HTTP client + playbooks) | `node:test` + tsx | mock fetch; no live studio |
| E2E (later) | Playwright | automate happy path |

Run via root: `pnpm test` (also part of `pnpm ci:check`).


## PR hygiene (when collaborating)

- One phase concern per PR when possible
- Update docs if interfaces change
- Link ADR when changing architecture
