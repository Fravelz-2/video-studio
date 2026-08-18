# Video Studio — Documentation

Internal docs for the **Linux native** studio (`apps/linux-studio/` on `feat/linux-native-studio`).

## How to read this

1. [stack/linux-native.md](stack/linux-native.md) — build, SLA, preview (libmpv), CI. Not chrome tokens.
2. [stack/ux-honesty.md](stack/ux-honesty.md) — product contract and chrome tokens (`Theme.h`).
3. [codebase/structure.md](codebase/structure.md) — tree and dependency direction.
4. [codebase/conventions.md](codebase/conventions.md) — Qt / Rust / tests.
5. [apps/linux-studio/CHANGELOG.md](../apps/linux-studio/CHANGELOG.md) — what the binary actually does.

The rest of `docs/` (superpowers specs/plans, vision, ADRs, ops, editor catalogs, `stack/tech-stack.md`, `stack/local-dev.md`) is historical from `main` or the web stack. Those files start with a **Historical** banner. Do not read them unless the user cites a file.

## Rule of thumb

The Qt binary does not call FFmpeg on the UI thread: the Rust engine and Python sidecars do the heavy work. See [linux-native.md](stack/linux-native.md).
