# Keyframes Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** CapCut-like keyframe animation for clips, canvas elements, and studio look with preview ↔ Studio export parity.

**Architecture:** Property `KeyframeTrack[]` on targets; pure interpolator + resolvers in `@video-studio/core`; UI diamonds / lanes / graph; ZoomPanel writes tracks; migrate legacy zoom.

**Tech Stack:** TypeScript, Zustand, React, Canvas export (Mediabunny), node:test for core.

**Spec:** `docs/superpowers/specs/2026-07-25-keyframes-animation-design.md`

## Global Constraints

- Keyframe times are local to the target (`0…duration`).
- Static base values remain; tracks override when present.
- Export v1 = Studio canvas path only (not worker FFmpeg).
- Easing presets only (no free Bézier).

---

### Task 1: Core keyframe types + interpolator

**Files:**
- Create: `packages/core/src/keyframes.ts`
- Create: `packages/core/src/keyframes.test.ts`
- Modify: `packages/core/src/types.ts`, `studio-extras.ts`, `index.ts`, `package.json`

- [x] Add `EasingId`, `Keyframe`, `AnimProperty`, `KeyframeTrack`; extend `Clip` / canvas / studio.
- [x] Implement easings + `interpolateNumber` + track helpers.
- [x] Add `node:test` script; write failing then passing tests for linear/ease/hold.
- [x] Export from `index.ts`; `pnpm --filter @video-studio/core typecheck`.

### Task 2: Resolvers + migration readers

**Files:**
- Modify: `packages/core/src/resolve-playback.ts`
- Create: `packages/core/src/migrate-animation.ts`
- Modify: `packages/core/src/keyframes.test.ts`

- [x] `resolveClipVisualAt`, `resolveCanvasElementAt`, `resolveLookAt`.
- [x] Migrate `Effect.zoom` / `zoomFragments` → tracks (read-path normalize).
- [x] Tests for resolve + migrate.

### Task 3: Mutators

**Files:**
- Create: `packages/core/src/mutators/keyframes.ts`
- Modify: `packages/core/src/mutators/timeline.ts` (remap on trim/split)
- Modify: `packages/core/src/index.ts`

- [x] upsert/delete/move KF, setEasing, applyPreset, remapAnimationOnTrim/Split.
- [x] Wire trim/split to remap; export mutators.

### Task 4: Render parity

**Files:**
- Modify: `VideoCanvas.tsx`, `draw-frame.ts`, `client-export.ts`, `PreviewPlayer.tsx`

- [x] Apply resolved clip transform/opacity/crop in preview and export.
- [x] Resolve canvas elements + look at `timeSec`.

### Task 5: Store + Inspector diamonds

**Files:**
- Modify: `project-store.ts`, `InspectorPanel.tsx`, icons if needed

- [x] Store actions for KF upsert/toggle/auto-keyframe on property change.
- [x] Diamond UI per animatable property; values from resolve at playhead.

### Task 6: Timeline lanes

**Files:**
- Create: `KeyframeLane.tsx`
- Modify: `TimelinePanel.tsx`, `TimelineClip.tsx`

- [x] Expandable lanes under selected clip; drag diamonds with snap + gesture undo.

### Task 7: Graph editor

**Files:**
- Create: `GraphEditorPanel.tsx`
- Modify: editor layout / Inspector

- [x] Value×time curve for active property; easing selector.

### Task 8: Canvas temporal + look tracks + audio gain

**Files:**
- Modify: `studio-extras.ts`, store, VideoCanvas, draw-frame, PreviewPlayer

- [x] `start`/`duration` on canvas elements; animate look tracks; apply gain to volume.

### Task 9: Zoom unify + presets + docs

**Files:**
- Modify: `ZoomPanel.tsx`, worker auto-zoom, docs

- [x] ZoomPanel writes KFs; migrate fragments on load; presets fade/zoom.
- [x] Update architecture + editor docs.
