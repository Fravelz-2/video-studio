# Talking Head → Short (productize A)

**Date:** 2026-07-25  
**Status:** Approved  
**Approach:** Harden existing MVP pipeline + Automate UX; no new product surface

## Goal

Make **Talking Head → Short** the reliable default Automate path: raw face-cam → vertical Short pack (MP4 + SRT + JPG + copy JSON) under ~5 intentional clicks, without manual FFmpeg.

## Context

- Presets: `talking-head-short-mvp`, `talking-head-short` in `packages/core/src/presets.ts`
- Worker steps already exist; quality/UX gaps block “productize”
- Source backlog: [desired-automation-features.md](../../roadmap/desired-automation-features.md) §A
- Journey: J1 in [user-journeys.md](../../vision/user-journeys.md)

## Design

### UX (Automate home)

1. Dropzone → select preset (default `talking-head-short` once A quality lands) → optional music checkbox → Process
2. Per-step progress; on failure show step name + log + **Retry step** / **Retry pipeline** (same `projectId` / asset — no re-upload)
3. On success: download links for `output.mp4`, `captions.srt`, `cover.jpg`, `copy.json` + **Abrir en editor**

### ASR

- Default `WHISPER_MODE=local` with `apps/worker/python/transcribe.py`
- If sidecar fails: fail the `transcribe` step with a clear error (no placeholder cues in happy path)
- `WHISPER_MODE=off` only for explicit empty transcript (dev)

### Vertical + zoom

- `fit-vertical`: face-aware crop when detection succeeds; `fitVerticalCenter` fallback
- `auto-zoom`: scale punches aligned to high speech-density windows from transcript

### Music + copy

- UI toggle maps to `bed-music.options.enabled`
- Skip with log if `storage/music/` empty
- `copywriting`: title from first strong sentence; hashtags from frequent content words + platform tags; write `copy.json`

### Acceptance

- [x] Clear ES/EN talking-head completes without manual FFmpeg
- [x] Pack is publish-usable with light or no timeline edits
- [x] Failed step shows name + retry without re-upload
- [x] Face-aware crop with center fallback (`estimateFaceCenterX` + opencv sidecar)
- [x] Bed music ducking via sidechaincompress
- [x] Auto-zoom speech peaks + face pan; worker export applies scale KF
- [x] Abrir en editor CTA after pack (hydrate Project from API)
- [x] `pnpm doctor:env` + `pnpm smoke:talking-head`

## Out of scope

Prompt→video (B); multi-clip batch (C).
