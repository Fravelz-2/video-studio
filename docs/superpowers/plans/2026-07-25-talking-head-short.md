# Talking Head → Short Implementation Plan

> **For agentic workers:** Execute task-by-task. Spec: [2026-07-25-talking-head-short-design.md](../specs/2026-07-25-talking-head-short-design.md)

**Goal:** Productize Talking Head → Short Automate pack (A1–A6).

**Architecture:** Harden worker steps + media helpers; add job retry APIs; polish `AutomateClient`.

**Tech Stack:** Next.js API routes, Prisma jobs, `@video-studio/media` FFmpeg, faster-whisper sidecar.

## Tasks

### Task 1: Retry APIs
- Add `POST /api/jobs/[id]/retry` — re-queue failed job from failed step (reset subsequent steps)
- Add `POST /api/jobs/[id]/retry-pipeline` — re-queue full pipeline on same project

### Task 2: Honest ASR
- Change `runWhisper` fallback: throw instead of placeholder cues unless `WHISPER_MODE=off`
- Document install in `docs/stack/local-dev.md`

### Task 3: Face-aware vertical + speech zoom
- Add `fitVerticalFace` in media (ffmpeg crop bias / optional detect); fallback center
- Drive `auto-zoom` keyframes from transcript word density peaks

### Task 4: Copy + music UX
- Improve `copywriting` heuristics
- AutomateClient: music checkbox, `copy.json` download, retry buttons
- Default preset → `talking-head-short`
