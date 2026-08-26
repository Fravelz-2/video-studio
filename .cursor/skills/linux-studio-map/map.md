# Mapa linux-studio

Raíz: `apps/linux-studio/`. Preview = libmpv. Jobs = Rust + FFmpeg + sidecars Python.

## Grafo

```
MainWindow (+ Shell / Preview / Project TUs)
  ├─ MediaLibraryPanel ──► EngineBridge.import / list_assets
  ├─ BackgroundPanel   ──► composition.background (huecos preview/export)
  ├─ AutomatePanel     ──► EngineBridge.enqueue / jobs
  ├─ TimelineWidget (+ Edit / Paint TUs) ──► JSON ──► EngineBridge.save/load_project
  ├─ PreviewHost + MpvWidget + TransportBar + CanvasOverlay  (libmpv, no engine)
  ├─ InspectorPanel + StudioSidePanels
  ├─ MotionPanel       ──► TimelineClip.effects → xfade en export; cue fade en preview
  ├─ CapturePanel + CapturePreviewFrame ──► ffmpeg/PipeWire ──► preview pantalla+cámara; importa al terminar
  ├─ StillStudioWindow (Ver → Editor de fotos / tecla 7) ──► StillPanel + StillWorkspace ──► extract_frame + bake PNG
  └─ ExportDialog + ExportWorker ──► EngineBridge.export_timeline
         │
         ▼
    EngineBridge ──► studio_engine.h (C ABI)
         │
         ▼
    studio-engine
      ├─ ffi.rs        ABI C
      ├─ engine.rs     import, persistencia, export_timeline
      ├─ jobs.rs       cola, enqueue_job, workers (impl Engine)
      ├─ lock.rs       flock worker.lock (un FFmpeg leader)
      ├─ pipeline.rs   dispatcher de pasos de preset
      ├─ studio-db     SQLite WAL  (~/.local/share/video-studio/studio.sqlite)
      ├─ studio-domain PresetId, ProjectMeta, AssetRef
      ├─ steps.rs      probe, silence-cut, transcribe sidecar, export
      ├─ clips.rs      highlights, bed, zoom, burn captions, packs
      ├─ sidecars.rs   python_bin + rutas transcribe.py / detect_face.py
      ├─ encode.rs     VAAPI/NVENC/x264
      ├─ composite.rs  filtros vf (look, canvas text)
      ├─ proc.rs       spawn/cancel FFmpeg (process group)
      ├─ paths.rs      concat demux
      └─ python/       transcribe.py, detect_face.py
```

## Tarea → archivos

| Tarea | Abrir |
| --- | --- |
| Prácticas / límites de capas | `docs/stack/linux-studio-code-practices.md` |
| Layout, rail, menús | `MainWindow.cpp` + `MainWindowShell.cpp`, `MainWindow.h`, `MainWindowHelpers.h`, `StudioSplitter.*` |
| Preview / playhead / proxies / scrub | `MainWindowPreview.cpp`, `PreviewController.*`, `preview/MpvWidget.*`, `PreviewHost.*`, `AspectGuideOverlay.*`, `AspectRatio.h`, `TransportBar.*`, `SequencePlayback.h`, `TimelineMath.h` |
| Proyecto / import / export glue | `MainWindowProject.cpp`, `ProjectSession.*` |
| Timeline NLE | `TimelineWidget.*` + `TimelineWidgetEdit.cpp` + `TimelinePaint.cpp`, `TimelineTypes.h`, `TimelineLane.h`, `TimelineRange.h` + `TimelineRangeStrip.*` (pistas +V/+A, mute/lock, marcadores, ripple/lift, rango export) |
| Tokens / QSS | `src/ui/Theme.h`, `resources/theme.qss` |
| Catálogo / import DnD | `MediaLibraryPanel.*`, `LibraryScanner.*`, `DropZoneWidget.*` |
| Tabs biblioteca / cajas | `UserMediaTab.*`, `ResourcesTab.*`, `MediaAssetRowWidget.*` |
| Automate / jobs UI | `AutomatePanel.*`, `JobCardWidget.*` |
| Overlay canvas (text/transform) | `CanvasOverlay.*` |
| Inspector | `InspectorPanel.*` |
| Subtítulos / títulos / mix | `StudioSidePanels.*` (módulo Textos) |
| Status bar | `StudioStatusBar.*` |
| Captura pantalla | `CapturePanel.*` + `CapturePreviewFrame.*` (módulo Grabar; preview pantalla+cámara; spawnea wf-recorder/ffmpeg en Qt, no el engine) |
| Still Studio (Foto) | `StillStudioWindow.*` (ventana satélite, tecla 7); `StillPanel.*`, `StillWorkspace.*`, `StillCanvas.*`, `StillTypes.h`; ABI `extract_frame` |
| Efectos / transiciones | `MotionPanel.*` (guarda `effects`; export xfade; preview fade cue + hint) |
| Fondo (huecos) | `BackgroundPanel.*`, `composition.background` en `ProjectSession`; preview `PreviewHost` + gap timer; export `concat_pieces_with_gaps` |
| Export UI | `ExportDialog.*`, `ExportWorker.*` |
| Proyectos (abrir/listar) | `ProjectsDialog.*` |
| ABI / puente Qt | `include/studio_engine.h`, `src/engine/EngineBridge.*`, `crates/studio-engine/src/ffi.rs` (`extract_frame`, `asset_duration`) |
| API local n8n | `crates/studio-daemon/` (`127.0.0.1:9473`), `docs/n8n-local.md` |
| Import / persistencia / export_timeline | `crates/studio-engine/src/engine.rs` |
| Cola / enqueue_job / workers | `crates/studio-engine/src/jobs.rs` (`impl Engine`) |
| Dispatcher pasos de preset | `crates/studio-engine/src/pipeline.rs` |
| Spawn / cancel FFmpeg | `crates/studio-engine/src/proc.rs` |
| Concat paths | `crates/studio-engine/src/paths.rs` |
| Pasos FFmpeg / ASR | `crates/studio-engine/src/steps.rs` |
| Clips / bed / zoom / SRT | `crates/studio-engine/src/clips.rs` |
| Sidecars Python | `crates/studio-engine/src/sidecars.rs`, `python/transcribe.py`, `python/detect_face.py` |
| Encoder HW | `crates/studio-engine/src/encode.rs` |
| Filtros vf | `crates/studio-engine/src/composite.rs` |
| SQLite schema | `crates/studio-db/src/lib.rs` |
| Presets y tipos | `crates/studio-domain/src/lib.rs` |
| Build / link `.so` | `CMakeLists.txt`, `Cargo.toml` |

`MainWindow.cpp` es el shell: leer por símbolo. Persistencia JSON está en `ProjectSession`; playback/proxies en `PreviewController`.

## Presets (`studio-domain::PresetId`)

| Id | Pasos |
| --- | --- |
| `silence-only` | probe → silence-cut → export |
| `captions-only` | probe → transcribe → burn-captions → export |
| `talking-head-short-mvp` | probe → silence-cut → transcribe → fit-vertical → burn-captions → thumbnail → export |
| `talking-head-short` | + noise-reduce, auto-zoom, bed-music, copywriting |
| `podcast-clips` / `long-highlights` | transcribe → highlight-detect → clip-batch |

## Rail

Medios / Fondo / Textos / Efectos / Grabar / Auto. Foto es ventana aparte (tecla 7).

## Datos runtime

`~/.local/share/video-studio/` — `studio.sqlite`, `uploads/`, `exports/`, `proxies/`, `tmp/`. Logs: `~/.local/state/video-studio/jobs.jsonl`.
