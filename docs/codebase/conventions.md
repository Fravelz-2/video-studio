# Conventions

This branch is Qt 6 C++ + Rust (`apps/linux-studio/`). Web/TypeScript conventions live on `main`.

## Language

- **Code, commits, docs:** English.
- **UI strings (personal):** Spanish allowed.

## Git

- **`main`**: frozen web stack (`apps/web`); no further web work unless explicitly requested.
- **`feat/linux-native-studio`**: native Qt studio only (`apps/linux-studio`). The web tree is not on this branch; do not re-add it.
- Conventional Commits: `feat|fix|docs|refactor|chore|test|perf|ci|style(scope): message`
- `git commit -F` message file; **no** Cursor co-author trailers.
- No force-push to `main`; no `--no-verify` unless explicitly requested.
- Do not commit `.env`, media binaries, or Whisper weights.

## Qt / C++

- Widgets: `PascalCase.cpp` / `.h` under `src/ui/`, `src/engine/`, `src/preview/`.
- ABI changes: `include/studio_engine.h` + `EngineBridge.*` + `ffi.rs` in the same change.
- Do not call FFmpeg on the UI thread.

## Rust

- Crates: `studio-domain`, `studio-db`, `studio-engine`.
- Modules: `snake_case.rs`. Engine session in `engine.rs`, job queue in `jobs.rs`, C ABI in `ffi.rs`.

## Testing

| Layer | Tool | What |
| --- | --- | --- |
| engine / db / domain | `cargo test -p studio-engine` (and sibling crates) | unit + job fixtures |
| presets (CI) | `scripts/ci-smoke.sh` | talking-head + long-clips smokes |
| environment | `scripts/doctor.sh` | ffmpeg, whisper venv, disk |

No Qt unit tests. Do not claim UI work done from `cargo test` alone.

## PR hygiene (when collaborating)

- One phase concern per PR when possible
- Update `docs/stack/linux-native.md` or `map.md` if interfaces change
