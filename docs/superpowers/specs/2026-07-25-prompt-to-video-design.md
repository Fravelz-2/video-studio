# Prompt → video (feature B)

**Date:** 2026-07-25  
**Status:** Approved  
**Approach:** New Automate mode + generative pipeline steps; reuse assemble → captions → export from A

## Goal

User enters a short brief; system produces a draft MP4 + editable `Project`. Timeline is for review, not building from scratch. Must not break upload→Automate (A/C).

## Context

- Almost nothing generative exists today
- Pipeline/job infra can host new steps
- Backlog §B; [ai/capabilities.md](../../ai/capabilities.md)

## Design

### Surface

Automate home gains mode tabs: **Upload** | **From prompt**. Prompt mode: textarea + language + Process (no file required).

### Pipeline preset `prompt-to-video`

1. `script` — brief → structured scenes `{ id, narration, visualHint, durationSec }[]`
2. `tts` — local stub or opt-in cloud; timed WAV/MP3 asset
3. `visuals` — Ken Burns stills / solid+text cards from hints (stock/API later)
4. `assemble` — build `Project` timeline tracks from scenes + VO
5. Reuse `transcribe` (optional) / `burn-captions` / `export`

### Privacy

Cloud keys optional via env; UI banner when a step would leave the machine. Local-first defaults (template script + espeak/ffmpeg sine fallback for TTS if no voice engine).

### Acceptance

- [ ] One-paragraph prompt → draft MP4 + editable project
- [ ] Separate mode/preset; A/C paths unchanged

## Out of scope

Cinema-grade generative video; SaaS quotas.
