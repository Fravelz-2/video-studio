# Still Studio `/photo` (v1)

**Date:** 2026-07-26  
**Status:** Implemented (v1)  
**Primary use case:** YouTube / Shorts thumbnails from a composed studio frame

## Goal

Dedicated Still Studio at `/photo` to capture or upload an image, crop to common social ratios, add simple text + grade, and download PNG/JPG (optionally save as a project asset).

## Product decisions

- Three entry points: `/photo` route, editor → “Abrir fotograma en Photo”, editor → “Descargar fotograma”.
- One photo UI only (no duplicate ModuleNav editor inside `StudioShell`).
- Composed stills use the **export canvas path** (`drawStudioFrame`), not a DOM screenshot of `VideoCanvas`.
- No DB-backed photo documents in v1; handoff via IndexedDB blob.

## Architecture

1. `composeStudioStill(project, assets, timeSec)` → `Blob` (studio look at playhead).
2. Editor writes blob + meta to IndexedDB handoff, navigates to `/photo`.
3. `photo-store` holds base image URL, crop, preset, grade, text overlays.
4. Canvas 2D renderer paints base + crop + grade + texts → download / `POST /api/assets`.

## Presets

| Id | Size | Label |
| --- | --- | --- |
| `youtube_thumb` | 1280×720 | YouTube |
| `shorts` | 1080×1920 | Shorts / TikTok |
| `square` | 1080×1080 | 1:1 |
| `project` | project width×height | Proyecto |
| `custom` | user size | Personalizado |

## Out of scope

- Generative AI, multi-layer design tool, background removal  
- Worker `thumbnail` step using studio look (follow-up)  
- ModuleNav `activeModule: "photo"` duplicate UI  
