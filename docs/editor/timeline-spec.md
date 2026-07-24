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

## Undo / redo

- Stack of `Project` snapshots or inverse patches (prefer patches for memory).
- Max 100 entries.
- Coalesce drag-trim updates while pointer down.

## Keyboard map (ideal)

| Shortcut | Action |
| --- | --- |
| Space | Play / pause |
| J / K / L | Shuttle (later) / pause / play |
| S | Split at playhead |
| Delete / Backspace | Delete (ripple if Ripple mode on) |
| B | Razor tool |
| V | Select tool |
| M | Marker at playhead |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Ctrl+S | Persist project |
| Ctrl+E | Export dialog |
| = / - | Zoom timeline |
| Home / End | Jump start / end |
| Arrow Left/Right | Frame step |
| Shift+Arrow | 1s step |
| Enter (Automate) | Process |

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
