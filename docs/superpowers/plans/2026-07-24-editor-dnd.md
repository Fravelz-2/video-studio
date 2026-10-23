# Editor DnD Implementation Plan

> **For agentic workers:** implement task-by-task; typecheck after UI wiring.

**Spec:** `docs/superpowers/specs/2026-07-24-editor-dnd-design.md`

## Tasks

1. `moveClip` + overlap helper in `packages/core`; export.
2. Store: `beginGesture` / `applyEphemeral` / `endGesture`, `moveClipTo`, `placeAssetOnTimeline` options, `trimClipById`.
3. `lib/drag-and-drop` payloads + hooks (asset, clip, track drop, canvas).
4. Wire `TimelinePanel` (move, drop, trim grips).
5. Wire `MediaLibrary` asset drag + `VideoCanvas` PDND.
6. Update `timeline-spec.md`; `pnpm --filter @video-studio/web typecheck`.
