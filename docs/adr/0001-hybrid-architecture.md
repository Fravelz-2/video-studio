# ADR 0001 — Hybrid architecture

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Status

Accepted

## Context

We need a web video editor that feels interactive but can process long recordings with full FFmpeg power. Pure browser (FFmpeg.wasm / WebCodecs-only) hits memory and filter limits. Pure server preview is laggy and costly.

## Decision

Use a **hybrid** model:

- **Client:** timeline, preview via `<video>` + overlays, project state.
- **Worker:** native FFmpeg, ASR, exports, written under `storage/`.
- **Shared:** `@video-studio/core` types and mutators; SQLite for jobs/projects.

## Consequences

- Must run a worker process locally (documented in local-dev).
- Preview may differ slightly from export (acceptable; proxies later).
- Clear package boundaries prevent calling FFmpeg from React.
