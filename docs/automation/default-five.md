# Default five (MVP automation)

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

The first automation slice users feel. Implemented across P2–P4; specified here as the **minimum delightful Automate path**.

## The five tasks

| # | Task | Step key | User-visible outcome |
| --- | --- | --- | --- |
| 1 | Remove silences | `silence-cut` | Tighter talking-head |
| 2 | Subtitles | `transcribe` + `burn-captions` | Burned captions + `.srt` |
| 3 | Music bed | `bed-music` | Soft bed with ducking (skippable) |
| 4 | Vertical export | `fit-vertical` + `export` | 1080×1920 MP4 |
| 5 | Thumbnail | `thumbnail` | Cover JPG |

## Happy path UX

1. Drop video.
2. Preset **Talking Head → Short** (includes these five; music optional checkbox).
3. Process → progress list of five (+ probe).
4. Download pack: `output.mp4`, `captions.srt`, `cover.jpg`.

## Acceptance criteria

- Silence cut removes gaps ≥ `minSilenceMs` below threshold without chopping mid-word (pad + merge).
- Captions align within ~300ms of speech for clear audio.
- Vertical crop keeps face roughly centered when detection available; else center crop.
- Thumbnail is a high-laplacian / smile heuristic frame or mid-video fallback.
- End-to-end works offline except optional cloud ASR.

## Out of scope for the five

Highlights, B-roll, color, multi-clip podcast — documented elsewhere.

**Note:** the product preset `talking-head-short` also includes `noise-reduce` and `auto-zoom` after the vertical fit (beyond this historical “five”). Treat this doc as the MVP core; see `packages/core/src/presets.ts` for the live step list.
