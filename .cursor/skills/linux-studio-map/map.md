# Mapa linux-studio

Raíz: `apps/linux-studio/`. Preview = libmpv. Jobs = Rust + FFmpeg + sidecars Python.

## Grafo

```
MainWindow
  ├─ MediaLibraryPanel ──► EngineBridge.import / list_assets
  ├─ AutomatePanel     ──► EngineBridge.enqueue / jobs
  ├─ TimelineWidget    ──► JSON ──► EngineBridge.save/load_project
  ├─ PreviewHost + MpvWidget + TransportBar + CanvasOverlay  (libmpv, no engine)
  ├─ InspectorPanel + StudioSidePanels
  ├─ CapturePanel      ──► ffmpeg/PipeWire ──► importa ruta al terminar
  └─ ExportDialog + ExportWorker ──► EngineBridge.export_timeline
         │
         ▼
    EngineBridge ──► studio_engine.h (C ABI)
         │
         ▼
    studio-engine
      ├─ ffi.rs        ABI C
      ├─ engine.rs     import, persistencia, export
      ├─ jobs.rs       cola y presets
      ├─ studio-db     SQLite WAL  (~/.local/share/video-studio/studio.sqlite)
      ├─ studio-domain PresetId, ProjectMeta, AssetRef
      ├─ steps.rs      probe, silence-cut, transcribe sidecar, export
      ├─ clips.rs      highlights, bed, zoom, burn captions, packs
      ├─ encode.rs     VAAPI/NVENC/x264
      ├─ composite.rs  filtros vf (look, canvas text)
      ├─ proc.rs       spawn/cancel FFmpeg
      ├─ paths.rs      concat demux
      └─ python/       transcribe.py, detect_face.py
```

## Tarea → archivos

| Tarea | Abrir |
| --- | --- |
| Layout, rail, menús, undo, hidratar proyecto | `src/ui/MainWindow.cpp`, `MainWindow.h` |
| Tokens / QSS | `src/ui/Theme.h`, `resources/theme.qss` |
| Catálogo / import DnD | `MediaLibraryPanel.*`, `LibraryScanner.*`, `DropZoneWidget.*` |
| Tabs biblioteca / filas | `UserMediaTab.*`, `ResourcesTab.*`, `MediaAssetRowWidget.*` |
| Automate / jobs UI | `AutomatePanel.*`, `JobCardWidget.*` |
| Timeline NLE | `TimelineWidget.*` |
| Preview / scrub / audio | `preview/MpvWidget.*`, `PreviewHost.*`, `TransportBar.*` |
| Overlay canvas (text/transform) | `CanvasOverlay.*` |
| Inspector | `InspectorPanel.*` |
| Subtítulos / mix / elementos | `StudioSidePanels.*` |
| Status bar | `StudioStatusBar.*` |
| Captura pantalla | `CapturePanel.*` |
| Export UI | `ExportDialog.*`, `ExportWorker.*` |
| Proyectos (abrir/listar) | `ProjectsDialog.*` |
| ABI / puente Qt | `include/studio_engine.h`, `src/engine/EngineBridge.*`, `crates/studio-engine/src/ffi.rs` |
| Import / persistencia / export | `crates/studio-engine/src/engine.rs` |
| Cola jobs / presets | `crates/studio-engine/src/jobs.rs` |
| Spawn / cancel FFmpeg | `crates/studio-engine/src/proc.rs` |
| Concat paths | `crates/studio-engine/src/paths.rs` |
| Pasos FFmpeg / ASR | `crates/studio-engine/src/steps.rs` |
| Clips / bed / zoom / SRT | `crates/studio-engine/src/clips.rs` |
| Encoder HW | `crates/studio-engine/src/encode.rs` |
| Filtros vf | `crates/studio-engine/src/composite.rs` |
| SQLite schema | `crates/studio-db/src/lib.rs` |
| Presets y tipos | `crates/studio-domain/src/lib.rs` |
| Sidecars | `python/transcribe.py`, `python/detect_face.py` |
| Build / link `.so` | `CMakeLists.txt`, `Cargo.toml` |

`MainWindow.cpp` (~1.5k) es el fichero grande de UI: leer por símbolo, no entero.

## Presets (`studio-domain::PresetId`)

| Id | Pasos |
| --- | --- |
| `silence-only` | probe → silence-cut → export |
| `captions-only` | probe → transcribe → burn-captions → export |
| `talking-head-short-mvp` | probe → silence-cut → transcribe → fit-vertical → burn-captions → thumbnail → export |
| `talking-head-short` | + noise-reduce, auto-zoom, bed-music, copywriting |
| `podcast-clips` / `long-highlights` | transcribe → highlight-detect → clip-batch |

## Rail

Auto / Editar / Subs / Captura.

## Datos runtime

`~/.local/share/video-studio/` — `studio.sqlite`, `uploads/`, `exports/`, `proxies/`, `tmp/`. Logs: `~/.local/state/video-studio/jobs.jsonl`.
