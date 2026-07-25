# Timeline specification

## Timebase

- Internal unit: **seconds** as `number` (float64).
- Display: `HH:MM:SS:FF` at project `fps`.
- Frame snap when fps known: `round(t * fps) / fps`.

## Tracks

- Ordered top → bottom in UI (first video track is V1).
- Clip overlap on the same track is **forbidden** in v1 validators; later: higher z within track.
- Default project after talking-head import: 1 video + 1 audio (+ caption track after ASR).

## Snapping

Snap candidates: clip start/end, playhead, markers, other selected clip edges. Threshold: 8 px at current zoom (converted to time).

## Drag and drop

Uses `@atlaskit/pragmatic-drag-and-drop` (same stack as WEB-Marcadores).

| Action | Behavior |
| --- | --- |
| Media → track | Drop asset on lane; `start` from cursor X / zoom |
| Move clip | Drag clip onto a same-type track; non-overlap resolve v1 |
| Trim | Edge grips (pointer); undo coalesced via `beginGesture` / `endGesture` |
| Canvas element | PDND + monitor; position in %; one undo entry per drag |

## Undo / redo

- Stack of `Project` snapshots or inverse patches (prefer patches for memory).
- Max 100 entries.
- Coalesce drag-trim / canvas / continuous edits while a gesture is open (`gestureBaseline`).

## Keyboard map

Implementado con `hotkeys-js` (mismo patrón que WEB-Marcadores). Ayuda en editor: `?` / menú Ayuda.

| Shortcut | Action | Status |
| --- | --- | --- |
| Space | Play / pause | Live |
| J / K / L | Bajar rate / pause / subir rate | Live (shuttle hold later) |
| S | Split at playhead | Live |
| Delete / Backspace | Delete contextual (elemento → zoom → clip) | Live |
| B | Razor tool | Live |
| V | Select tool | Live |
| H | Hand tool (stub) | Live |
| M | Marker at playhead | Live |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo | Live |
| Ctrl+S | Persist project now | Live |
| Ctrl+E | Abrir Ajustes / export | Live |
| = / - | Zoom timeline | Live |
| Home / End | Jump start / end | Live |
| Arrow Left/Right | Frame step | Live |
| Shift+Arrow | 1s step | Live |
| ? / Ctrl+/ | Shortcuts help | Live |
| Esc | Clear selection / close help | Live |
| Enter (Automate) | Process | Later |

## Playhead & selection

- Single playhead; selection is clip ids in store.
- Preview seeks to playhead; during play, RAF syncs overlays.

## Performance budgets

| Clips on timeline | Target scrub FPS |
| --- | --- |
| ≤ 50 | 60 |
| ≤ 200 | 30 |
| > 200 | Require proxies |

Virtualize track lanes when clip count is high; do not mount a DOM node per waveform sample.
