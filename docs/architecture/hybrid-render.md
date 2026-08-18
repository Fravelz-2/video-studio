# Hybrid render

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Preview (client)

**Purpose:** Scrubbing, cut decisions, caption placement, property keyframes — interactive and approximate.

| Concern | Approach |
| --- | --- |
| Playback | HTML `<video>` / `<audio>` backed by blob or `/api/media/[assetId]` |
| Overlays | Canvas or DOM overlays synced to `currentTime` |
| Animated props | `resolveClipVisualAt` / `resolveLookAt` / composition zoom tracks |
| Timeline edits | Pure `Project` mutations in Zustand; no re-encode |
| Proxies (later) | Worker generates low-res proxy MP4 for heavy sources |
| Accuracy | Frame-accurate enough for edit decisions; not color-managed |

### Preview limits

- Browser memory: prefer streaming from disk via API over loading whole files into RAM.
- Codec support depends on the browser (H.264 + AAC is the supported baseline).
- Effects that need pixel pipelines (heavy color, AI B-roll) show placeholders until export.
- On Vercel, `/api/assets/:id/timeline-preview` and FFmpeg poster extract return **501**; native FFmpeg lives on the worker / local Next.

## Export (worker)

**Purpose:** Deterministic, high-quality artifacts via native FFmpeg.

| Profile | Resolution | Notes |
| --- | --- | --- |
| `youtube-1080` | 1920×1080 16:9 | Default longform |
| `shorts-1080` | 1080×1920 9:16 | Center/face crop or manual crop rect |
| `square-1080` | 1080×1080 1:1 | Social |
| `proxy-540` | 960×540 | Edit proxy only |

### Export pipeline sketch

1. Resolve `Project` → linear list of segments (flattened clips with in/out).
2. Build filter_complex (trim, concat, scale/crop, subtitles, loudnorm).
3. Write to `storage/exports/{jobId}/output.mp4`.
4. Sidecar: `.srt`, `.json` metadata, thumbnail `.jpg`.

### Progress

FFmpeg `-progress pipe:1` parsed into `Job.progress` 0–100 within the current step; overall progress weights steps from the pipeline definition.

## Formats

| Stage | Container | Video | Audio |
| --- | --- | --- | --- |
| Ingest prefer | MP4/MOV/MKV/WebM | H.264/H.265/VP9 | AAC/Opus/PCM |
| Export default | MP4 | H.264 yuv420p | AAC 192k |
| Captions | SRT + optional ASS burn-in | — | — |

## Failure modes

- Missing codec → remux/transcode probe step fails with actionable error.
- Disk full → job fails before write; tmp cleaned.
- Cancelled job → kill FFmpeg process group; mark job `cancelled`.

## Client Studio export

Frame-accurate canvas path (`drawStudioFrame`) applies clip FX, masks, and transitions. Preview CSS is approximate (feather/invert may differ). Worker FFmpeg Automate export does **not** apply clip FX/masks/transitions — warn in UI. "Studio 720p" is the same Studio canvas at lower resolution, not a separate WASM scale/pad path.

## Why not FFmpeg.wasm for export

WASM is fine for tiny ops demos; native FFmpeg is faster, supports full filters, and matches creator expectations for long sources. Preview stays in-browser so UX remains snappy.
