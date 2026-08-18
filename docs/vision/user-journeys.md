# User journeys

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## J1 — Fast Automate (primary)

**Goal:** Raw talking-head → vertical Short with captions.

1. Open `/` (Studio draft; module **IA / Procesar** with dropzone).
2. Drag `recording.mp4` onto the dropzone (or file picker / Medios).
3. System creates `Asset` + `Project`, probes media on the worker.
4. User selects preset **Talking Head → Short**.
5. User clicks **Procesar con preset**.
6. UI shows `Job` progress per `PipelineStep`.
7. On success: download MP4, SRT, thumbnail; CTA **Abrir en editor** (hydrates captions → Subs).
8. Optional: tweak captions / cut points on timeline; re-export (Studio or worker pack).

**Failure path:** Job fails on a step → show step name + actionable hint → **Reintentar paso** or **Reintentar pipeline** without re-uploading.

## J2 — Podcast → clips

1. Upload long podcast audio or video.
2. Preset **Podcast → Clips**.
3. Pipeline: silence/tighten → transcribe → highlight detection → N clip exports (vertical + square) → copy per clip.
4. Review clip list; discard weak ones; open survivors in editor.

## J3 — Long → highlights

1. Upload stream/VOD.
2. Preset **Long → Highlights**.
3. Scene + energy + transcript scoring produce markers.
4. User confirms selected ranges; export batch.

## J4 — Edit-first (secondary)

1. User opens `/edit/[projectId]` with imported assets.
2. Builds timeline manually (cut, split, ripple, overlays).
3. Runs AI actions from the AI panel (transcribe selection, auto-zoom clip, suggest B-roll).
4. Enqueues export job with chosen profile.

## J5 — Re-process without re-upload

1. From project page, change preset params (silence threshold, caption style, aspect).
2. Re-run pipeline; previous artifacts kept under `storage/exports/` with new job id.
3. Diff or pick preferred export.

## Journey map (ideal)

```text
Upload ──► Probe ──► Project
              │
              ├─► Automate preset ──► Pipeline Job ──► Artifacts
              │                                              │
              └─► Edit timeline ◄──── Open in editor ◄───────┘
                        │
                        └─► Export Job ──► Artifacts
```

## UX constraints for speed

- No account wall on local v1.
- Default preset pre-selected based on aspect ratio / duration heuristics.
- Keyboard: `Enter` confirms Process when dropzone has a file and a preset.
- Never block the UI thread on FFmpeg; all heavy work is jobs.
