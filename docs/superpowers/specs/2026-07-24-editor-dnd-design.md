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

- `moveClip(project, clipId, { trackId, start }, { mode })` — type-compatible tracks; `snap-edge` | `strict` via `timeline-snap`.
- `placeAssetOnTimeline(asset, { trackId?, start? })` — type check + snap/strict; default playhead / auto track.
- `applyEphemeral` / `beginGesture` / `endGesture` / `cancelGesture` so mid-drag does not flood undo.
- UI: `snapEnabled` toggle (imán) + drop caret.

## Out of scope v1

Multi-select, ripple-move / magnetic insert, Premiere overwrite, track reorder, resize canvas via PDND.

## Files

- `apps/web/src/lib/drag-and-drop/*`
- `packages/core/src/mutators/timeline.ts` (`moveClip`)
- `TimelinePanel`, `MediaLibrary`, `VideoCanvas`, `project-store`
- `docs/editor/timeline-spec.md` (drag section)
