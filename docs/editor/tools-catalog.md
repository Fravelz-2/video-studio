# Tools catalog (ideal finished editor)

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Status legend for roadmap tracking: **Doc** = specified only · **P#** = planned implementation phase.

## Selection & navigation

| Tool | Behavior | Phase |
| --- | --- | --- |
| Select | Click clip; shift multi-select | P5 / V key Live |
| Hand / pan timeline | Not implemented (docs previously claimed H Live) | Later |
| Zoom timeline | `=` / `-` / pinch | Live (`=`/`-`) |
| Playhead scrub | Click ruler / drag | P5 |
| Keyboard shortcuts help | `?` / Ctrl+/ dialog | Live |

## Cutting

| Tool | Behavior | Phase |
| --- | --- | --- |
| Razor / split | Split at playhead | P5 |
| Trim edges | Drag in/out on clip | P5 |
| Ripple delete | Delete + close gap | P5 |
| Roll edit | Adjust shared cut | P6 |
| Slip / slide | Content vs position | P7 |
| Silence cut (AI) | Remove silent ranges | P2 |

## Timeline structure

| Tool | Behavior | Phase |
| --- | --- | --- |
| Add track | video/audio/caption/overlay | P5 |
| Lock / mute / hide track | Per-track flags | P5 |
| Markers | Add / jump / color | P5 |
| Snapping | Clip edges, playhead, markers | P5 |
| Linked AV | Keep video+audio linked by default | P6 |

## Transform & framing

| Tool | Behavior | Phase |
| --- | --- | --- |
| Position / scale | Inspector + ◇ keyframes (preview/export Studio) | Live |
| Crop | Rect crop in transform (+ KF diamonds) | Live |
| Fit vertical / horizontal | Preset crops | P4 |
| Keyframe graph / presets | Graph panel + fade/zoom punch in Inspector | Live |
| Auto-zoom (AI) | Worker writes clip/composition `animation` tracks | Live |
| Composition zoom | Keyframe tracks on composition (`studio.animation`); no Zoom module | Live |
| Speed / reverse | Clip effect (speed Live; reverse no) | Live / P6 |

## Captions

| Tool | Behavior | Phase |
| --- | --- | --- |
| Transcribe | ASR → transcript + caption track | P3 |
| Edit caption blocks | Text + timing | P5 |
| Style presets | Word highlight, position, font | P4 |
| Burn-in vs soft SRT | Export options | P3 |

## Audio

| Tool | Behavior | Phase |
| --- | --- | --- |
| Gain / mute | Clip/track | P5 |
| Fade in/out | Handles | P6 |
| Noise reduction | Worker filter / RNNoise | P6 |
| Loudness normalize | EBU R128 / loudnorm | P4 |
| Bed music | Duck under speech | P6 |
| Beat-sync cuts | Optional advanced | P8 |

## Color & look

| Tool | Behavior | Phase |
| --- | --- | --- |
| Clip effect stack | Parametric CSS + overlays (blur, B/N, sepia, brillo, sat, tono, invert, vignette, glow, grain, sharpen, **duotone**, **hatch**) | Live Studio |
| Geometric mask | Rect / ellipse / **roundRect** / **polygon** (editable points) + feather + invert (+ KF bbox) | Live Studio |
| Basic grade | Composition look B/C/S (Inspector Color) | Live |
| Auto color | Heuristic / model | P8 |
| LUTs | Import .cube | P8 |

## Overlay & B-roll

| Tool | Behavior | Phase |
| --- | --- | --- |
| Image / video overlay | Overlay track | P7 |
| Titles / lower thirds | Text overlay | P7 |
| AI B-roll insert | Topic → stock/gen placeholder | P8 |
| Transitions | Fade / crossfade / wipe / slide / zoom (same-track) | Live |

## Export & deliverables

| Tool | Behavior | Phase |
| --- | --- | --- |
| Export profiles | 16:9 / 9:16 / 1:1 | P4 |
| Client export (Studio) | Mediabunny canvas + look/zoom/elementos + FFmpeg audio | Live (Ajustes) |
| Client export (Studio 720p) | Same Studio canvas, max 720p | Live (Ajustes) |
| Mockup 3D bake | GLB+HDRI+video texture en preview y export frame-a-frame | Live (Ajustes) |
| Thumbnail generator | Frame pick + AI suggest | P4 |
| Copywriting | Title, description, hashtags | P7 |
| Multi-export batch | Highlights set | P7 |

## Automation entry points

Every AI/automation step is also a **tool** invokable from the AI panel on a selection or full project — same `PipelineStepKey` as worker steps.
