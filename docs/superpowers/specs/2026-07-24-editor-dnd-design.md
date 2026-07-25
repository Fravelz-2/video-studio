# Editor drag-and-drop (hybrid PDND)

**Date:** 2026-07-24  
**Status:** Approved  
**Library:** `@atlaskit/pragmatic-drag-and-drop` (same as WEB-Marcadores)

## Goal

NLE-like drag: media → timeline, move clips (time + track), trim edges, reposition canvas elements.

## Approach

**Hybrid**

| Interaction | Mechanism |
| --- | --- |
| Media → track drop | PDND `draggable` + `dropTargetForElements` |
| Move clip (start / track) | PDND + live `patch` during drag; one undo entry on drop |
| Trim left/right | Pointer capture on edge grips; coalesce undo on pointerup |
| Canvas element move | PDND + monitor; ephemeral patch; commit on drop |

## Payload types

- `studio-asset` — `{ assetId }`
- `studio-clip` — `{ clipId, trackId }`
- `studio-canvas-element` — `{ elementId }`

Drop targets: timeline track lane (`trackId`), canvas layer.

## Core / store

- `moveClip(project, clipId, { trackId, start })` — type-compatible tracks; resolve non-overlap v1.
- `placeAssetOnTimeline(asset, { trackId?, start? })` — default playhead / auto track.
- `applyEphemeral` / `beginGesture` / `endGesture` (or equivalent) so mid-drag does not flood undo.

## Out of scope v1

Multi-select, full snap grid, ripple-move, track reorder, resize canvas via PDND.

## Files

- `apps/web/src/lib/drag-and-drop/*`
- `packages/core/src/mutators/timeline.ts` (`moveClip`)
- `TimelinePanel`, `MediaLibrary`, `VideoCanvas`, `project-store`
- `docs/editor/timeline-spec.md` (drag section)
