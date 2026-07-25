# Fix mockups 2D/3D Implementation Plan

> Spec companion: observed bug in Reproductor (mockup 2D/3D selected but no device frame). Do not edit the Automate A→C→B plan.

**Goal:** Make 2D CSS/canvas frames and 3D GLB+screen mockups reliably visible in preview and client export.

**Architecture:** Keep `studio.mockup` as source of truth. Fix exclusivity UX, give 2D an outer margin so bezels read on 9:16, harden 3D load/calibration with fallbacks so video never stays invisible.

**Tech stack:** React / R3F / drei, Three.js baker, `VideoCanvas`, `draw-frame.ts`.

## Problem

With **iPhone 15** active (3D) and/or **S24-Ultra** (2D), the Reproductor shows full-bleed media and no device chrome. Pose 3D thumbnail also lacks a clear device.

## Root causes (code)

| Area | File | Issue |
| --- | --- | --- |
| 3D preview | `Mockup3DPreview.tsx` | Video set to `opacity-0`; if GLB/Suspense fails or screen plane is mis-calibrated, user sees empty/wrong frame with no error |
| Calibration | `SCREEN_BY_DEVICE` in preview + `mockup3d-baker.ts` | Hardcoded offsets may not match real GLBs |
| 2D preview | `VideoCanvas.tsx` `FRAME_STYLES` | Border wraps the full aspect box; on 9:16 fullscreen the bezel is easy to miss / looks like raw video |
| Export parity | `draw-frame.ts` | Phone mockups mostly draw a notch pill; weak outer bezel |
| UX | `MockupPanel.tsx` | 2D id can remain set while 3D wins (`frameId = "none"`), looking like dual selection |

## Tasks

### Task 1: Diagnose

- [ ] Confirm `MOCKUP_3D_DEVICES` URLs vs `apps/web/public/openvid/models/*.glb`
- [ ] Repro 2D (`s24-ultra`, `iphone-slim`, `macos`) on 16:9 and 9:16
- [ ] Repro 3D `iphone-15` with console Network/WebGL errors

### Task 2: Exclusivity + load errors

- [ ] Only one active highlight (2D **or** 3D)
- [ ] ErrorBoundary / load error banner when GLB or HDRI fails
- [ ] If 3D fails: restore visible HTML video (do not leave `opacity-0`)

**Files:** `MockupPanel.tsx`, `Mockup3DPreview.tsx`, `VideoCanvas.tsx`

### Task 3: Readable 2D frames

- [ ] When `mockup2dId !== "none"`, inset media inside a device body with outer margin
- [ ] Stronger phone bezels (radius, border width, notch)
- [ ] Mirror geometry in `drawStudioFrame` for export parity

**Files:** `VideoCanvas.tsx`, `draw-frame.ts`

### Task 4: Calibrate 3D + baker

- [ ] Tune `SCREEN_BY_DEVICE` per device until video sits in the display
- [ ] Share layout constants between preview and baker (single module)
- [ ] Pose thumbnail: loading/error states; same model URL

**Files:** new `mockup3d-layout.ts` (or similar), `Mockup3DPreview.tsx`, `mockup3d-baker.ts`, `MockupPanel.tsx`

### Task 5: Aspect sync

- [ ] Preview frame aspect follows project/export aspect (or synced `look.aspectRatio`) so mockup framing matches output

### Task 6: Verify

- [ ] Each 2D id visible in preview
- [ ] Each 3D device shows GLB + screen content
- [ ] Toggle 2D ↔ 3D ↔ none without stuck invisible video
- [ ] Client export includes 2D chrome and 3D bake

## Verification notes (2026-07-25)

Implemented:

- Shared `mockup3d-layout.ts` + Draco GLTF load for preview/baker/panel
- Camera auto-fit; video mapped to screen meshes when named, else fallback plane
- HTML video stays visible until 3D `ready` (no blind `opacity-0`)
- 2D bezels with outer body padding in `VideoCanvas` + `drawStudioFrame`
- Preview aspect follows `project.width/height`
- Mutual exclusivity clarified in MockupPanel

Manual check: open Mockups → try each 2D id, then each 3D device; confirm export still composites.
