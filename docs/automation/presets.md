# Automation presets

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Presets are named `Pipeline` definitions in `packages/core`. Users pick a card; advanced users edit steps.

## Built-in presets

### `talking-head-short`

**Goal:** Face-cam / monologue → vertical Short.

Steps:

1. `probe`
2. `silence-cut` (pad 120ms, threshold −35 dB)
3. `noise-reduce` (light)
4. `transcribe` (`es` default; UI can override `en` / `auto`)
5. `fit-vertical` (9:16, face-center; caches `_faceX`)
6. `auto-zoom` (speech peaks + face pan; reuses face cache)
7. `burn-captions` (burn once into working media)
8. `bed-music` (optional library track, duck under speech)
9. `thumbnail` (speech peak or ~35% duration)
10. `copywriting`
11. `export` (`shorts-1080`, `burn: false` — soft SRT only)

### `podcast-clips`

1. `probe`
2. `silence-cut` (more aggressive)
3. `transcribe`
4. `highlight-detect` (top N, `awaitReview: true`)
5. UI review gate → `clip-batch` (N packs under `exports/{job}/clips/`)

### `long-highlights`

1. `probe`
2. `transcribe`
3. `highlight-detect` (density + keyword boost, `awaitReview: true`)
4. User confirmation gate (UI) before batch export
5. `clip-batch`

### `prompt-to-video`

1. `script` → `tts` → `visuals` → `assemble` → captions/thumb/copy → `export`
2. Created via Automate mode **Desde prompt** (no file upload)

### `captions-only`

1. `probe` → `transcribe` → `burn-captions` → `export` (keep aspect)

### `silence-only`

1. `probe` → `silence-cut` → `export`

## Preset parameters (user-facing)

| Param | Applies to | Default |
| --- | --- | --- |
| language | ASR | `es` |
| silenceThresholdDb | silence-cut | `-35` |
| minSilenceMs | silence-cut | `400` |
| aspect | fit-vertical | `9:16` |
| burnCaptions | captions | `true` |
| musicTrackId | bed-music | `none` |
| maxHighlights | highlight presets | `5` |

## Custom presets

JSON/YAML in user config (later): ordered `PipelineStepDef[]` validated against allowed keys.
