# Prompt → video Implementation Plan

> Spec: [2026-07-25-prompt-to-video-design.md](../specs/2026-07-25-prompt-to-video-design.md)

**Goal:** From-prompt Automate mode with script → tts → visuals → assemble → export.

## Tasks

### Task 1: Types + preset
- Add step keys `script`, `tts`, `visuals`, `assemble`
- Preset `prompt-to-video`

### Task 2: Worker handlers
- Local script planner (heuristic/LLM-optional)
- TTS via espeak/ffmpeg or silence bed + caption-as-VO fallback
- Visuals: color cards + Ken Burns stills
- Assemble timeline Project

### Task 3: Prompt job without upload
- API create project + synthetic silent asset or prompt payload
- AutomateClient mode tab **From prompt**

### Task 4: Privacy banner
- Show when cloud env keys present / steps would call external APIs
