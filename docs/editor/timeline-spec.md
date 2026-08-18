# Timeline specification

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Timebase

- Internal unit: **seconds** as `number` (float64).
- Display: `HH:MM:SS:FF` at project `fps`.
- Frame snap when fps known: `round(t * fps) / fps`.

## Tracks

- Ordered top → bottom in UI (first video track is V1).
- Clip overlap on the same track is **forbidden** in v1 validators; later: higher z within track.
- Default project after talking-head import: 1 video + 1 audio (+ caption track after ASR).

## Snapping

Snap candidates: clip start/end (same track), playhead, markers. Threshold: **8 px** at current zoom (converted to time).

- **Imán ON** (toolbar magnet, default; persisted as `vs.timeline.snap`): frame-snap + edge snap; if the drop would overlap, stick to the nearest free edge **within** the threshold; otherwise reject.
- **Imán OFF**: frame-snap only (`fps`); overlapping drops are **rejected** (no teleport / gap-jump).
- Ripple / magnetic insert / Premiere overwrite: **out of scope**.

## Drag and drop

Uses `@atlaskit/pragmatic-drag-and-drop` (same stack as WEB-Marcadores).

| Action | Behavior |
| --- | --- |
| Media → track | Drop on type-compatible lane (`video`/`audio`/`overlay`); live caret; snap/strict placement |
| Move clip | Live ephemeral preview + ghost; same-type tracks only; one undo on drop via `beginGesture` / `endGesture` |
| Trim | Edge grips; snap to playhead/edges when magnet ON; clamp to media `probe.durationSec` when known |
| Canvas element | PDND + monitor; position in %; one undo entry per drag |
| Esc mid-gesture | Cancels open gesture (`cancelGesture`) before clearing selection |

Invalid lane / overlap: danger tint + notice; no commit.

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
| H | Hand tool | Not implemented |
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
