# Mapa linux-studio

Raíz: `apps/linux-studio/`. Preview = libmpv. Jobs = Rust + FFmpeg + sidecars Python.

~19,6k LOC C++ en 114 archivos (`src/`, `include/`) y ~8,8k LOC Rust en
`crates/`. 93 tests de Cargo en studio-engine y 24 binarios de CTest.

## Grafo

```
MainWindow (+ Shell / Preview / Project / Import TUs)
  ├─ MediaLibraryPanel ──► EngineBridge.import / list_assets
  ├─ BackgroundPanel   ──► composition.background (huecos preview/export)
  ├─ AutomatePanel     ──► EngineBridge.enqueue / jobs
  ├─ TimelineWidget (+ Edit / Paint TUs) ──► JSON ──► EngineBridge.save/load_project
  ├─ PreviewHost + MpvWidget + SequenceCompositor + TransportBar + CanvasOverlay
  ├─ InspectorPanel + StudioSidePanels
  ├─ MotionPanel + FilterStackWidget ──► TimelineClip.transition/filters → xfade + vf
  ├─ CapturePanel + CapturePreviewFrame ──► ffmpeg/PipeWire ──► preview pantalla+cámara; importa al terminar
  ├─ StillStudioWindow (Ver → Editor de fotos / tecla 7) ──► StillPanel + StillWorkspace ──► extract_frame + bake PNG
  └─ ExportDialog + ExportQueue + ExportWorker ──► EngineBridge.export_timeline / export_still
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
      ├─ studio-store  .vstudio JSON + cola de jobs en data_root
      ├─ studio-domain PresetId, ProjectMeta, AssetRef
      ├─ steps.rs      probe, silence-cut, transcribe sidecar, export
      ├─ clips.rs      highlights, bed, zoom, burn captions, packs
      ├─ sidecars.rs   python_bin + rutas transcribe.py / detect_face.py
      ├─ encode.rs     VAAPI/NVENC/x264
      ├─ composite.rs  filtros vf (look, canvas text)
      ├─ proc.rs       spawn/cancel FFmpeg (process group)
      ├─ paths.rs      concat demux
      └─ python/       transcribe.py, detect_face.py
    studio-daemon    HTTP 127.0.0.1:9473 (n8n), mismo Engine
    studio-mcp       stdio MCP (Cursor). Mismo Engine, sin puerto
```

## Tarea → archivos

| Tarea | Abrir |
| --- | --- |
| Identidad / loop | `docs/stack/product-identity.md` |
| Prácticas / límites de capas | `docs/stack/linux-studio-code-practices.md` |
| Reglas que el agente debe respetar | `.cursor/rules/linux-studio-ui-thread.mdc`, `-ffi.mdc`, `-ui-tokens.mdc` |
| Verificar antes de commit | `.cursor/skills/linux-studio-verify/SKILL.md` |
| Layout, rail, menús | `MainWindow.cpp` + `MainWindowShell.cpp`, `MainWindow.h`, `MainWindowHelpers.h`, `StudioSplitter.*` (`StudioStackSplit` = preview/timeline) |
| Ajustes (Ayuda) | `SettingsDialog.*`, `QSettings` claves `timeline/filmstripRepeat`, `timeline/minSpanSeconds` |
| Preview / playhead / proxies / scrub | `MainWindowPreview.cpp`, `PreviewController.*`, `preview/MpvWidget.*`, `PreviewHost.*`, `AspectGuideOverlay.*`, `AspectRatio.h`, `TransportBar.*`, `TransportClock.h`, `PreviewMode.h`, `SequencePlayback.h`, `TimelineMath.h`, `ClipTransformGeom.h` |
| Proyecto / import / export glue | `MainWindowProject.cpp`, `ProjectSession.*` |
| Timeline NLE | `TimelineWidget.*` + `TimelineWidgetEdit.cpp` + `TimelinePaint.cpp`, `TimelineTypes.h`, `TimelineLane.h`, `TimelineRange.h` + `TimelineRangeStrip.*` (pistas +V/+A, V1 abajo / números hacia arriba, mute/lock, scroll H/V, marcadores, ripple/lift, rango export) |
| Reglas puras del timeline (con test) | `TimelineSnap.h` (snap), `TimelineCoordinate.h` (px↔s y filas Y), `TimelineHit.h` (cuerpo/asa/cabezal), `TimelineDrop.h` (ghost Place/NewTrack/Magnet/Blocked), `TimelineMath.h` (speed), `TimelineSpan.h`, `TimelineRange.h`, `TimelineLane.h` (solape, orden V↑/A↓, A/V al soltar; `guessMediaStreams` ignora el proxy `.mp4`), `ClipProxyBind.h` (path→proxy), `ClipTransformGeom.h` (rect/asas de transform en el preview), `PreviewMode.h` (Secuencia/Medio: toggle, skip, compositor, vf de clip) |
| Filmstrip / waveform / caché de medios | `TimelineMediaCache.*`, `TimelineMediaKeys.h` (onda 8 kHz, sobre `waveEnvelope`), `LruOrder.h` |
| Tamaño de archivo (B→TB) | `FormatBytes.h` |
| Tiempo de regla / relojes (m:ss) | `FormatTime.h`, `TransportClock.h` |
| Inspector | `InspectorPanel.*`, `InspectorCopy.h` |
| Parseo del JSON del engine | `EngineJson.h` (assets, id de import, proxies pendientes) |
| Estado del sistema (ffmpeg, whisper…) | `DoctorCache.h` — nunca `EngineBridge::doctorJson()` directo |
| Trabajo fuera del hilo de UI | `StudioAsync.h` (`runIo`) |
| Deshacer / rehacer | `EditHistory.h` |
| Tokens / QSS | `src/ui/Theme.h` (incluye `setTone` para roles `danger`/`ok`/`accent`), `resources/theme.qss` |
| Iconos (HiDPI) | `IconHelper.*` — rasteriza por `devicePixelRatio` |
| Catálogo / import DnD | `MediaLibraryPanel.*`, `MediaFolderBin.*`, `MediaBins.h` (carpetas virtuales), `LibraryScanner.*`, `DropZoneWidget.*` |
| Tabs biblioteca / cajas | `UserMediaTab.*`, `ResourcesTab.*`, `MediaAssetRowWidget.*`, `AssetListWidget.*` |
| Automate / jobs UI | `AutomatePanel.*`, `JobCardWidget.*`, `AutomateLabels.h` (etiquetas ES + test) |
| Overlay canvas (text/transform) | `CanvasOverlay.*`, `ClipTransformGeom.h` (asas de escala/posición del clip en el reproductor) |
| Subtítulos / títulos / mix | `StudioSidePanels.*` (módulo Textos) |
| Status bar | `StudioStatusBar.*` |
| Captura pantalla | `CapturePanel.*` + `CapturePreviewFrame.*` (módulo Grabar; preview pantalla+cámara; spawnea wf-recorder/ffmpeg en Qt, no el engine) |
| Elección de backend de captura | `CaptureBackend.*` (`assembleCaptureCaps` es puro y tiene test) |
| Portal de pantalla en Wayland | `PortalScreencast.*` (sesión D-Bus asíncrona, sin bucle anidado) |
| Efectos de preview | `PreviewEffects.h`, `SequenceLayerFx.h`, `EffectCatalog.h`, `CompositionResolve.h`, `KeyframeMath.h`, `TransitionBlend.h` |
| Still Studio (Foto) | `StillStudioWindow.*` (ventana satélite, tecla 7); `StillPanel.*`, `StillWorkspace.*`, `StillCanvas.*`, `StillTypes.h`; ABI `extract_frame` |
| Efectos / transiciones | `MotionPanel.*`, `FilterStackWidget.*` (transition + filters; export xfade/LUT/chromakey) |
| Compositor secuencia | `preview/SequenceCompositor.*`, `preview/DecoderSlot.*` (xfade/PiP en teselas; capa base = mpv, también al escalar) |
| Fondo (huecos) | `BackgroundPanel.*`, `composition.background` en `ProjectSession`; preview `PreviewHost` + gap timer; export `concat_pieces_with_gaps` |
| Export UI | `ExportDialog.*`, `ExportQueue.*`, `ExportWorker.*`, `ExportClipIsolate.h`, `ExportQueueModel.h` |
| Proyectos (abrir/listar) | `ProjectsDialog.*` |
| ABI / puente Qt | `include/studio_engine.h`, `src/engine/EngineBridge.*`, `crates/studio-engine/src/ffi.rs` (`extract_frame`, `relink_asset`, `create_project_at`) |
| API local n8n | `crates/studio-daemon/` (`127.0.0.1:9473`), `docs/n8n-local.md` |
| MCP local (stdio) | `crates/studio-mcp/` (`video-studio-mcp`), briefs en `agent/` |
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
| Persistencia `.vstudio` / jobs JSON / recents | `crates/studio-store/` (`ProjectFile`, `JobStore`, `recents.json`) |
| Guardas de escritura en disco | `crates/studio-engine/src/fs_guard.rs` |
| Presets y tipos | `crates/studio-domain/src/lib.rs` |
| Build / link `.so` | `CMakeLists.txt`, `Cargo.toml` (LTO thin, PCH de Qt) |
| Formato / lint | `.clang-format`, `.clang-tidy`, `rustfmt.toml`, `.editorconfig` |

`MainWindow` está partido en cinco unidades de traducción que comparten
`MainWindow.h`: `MainWindow.cpp` (shell, rail, menús), `MainWindowShell.cpp`
(construcción de paneles y diálogos), `MainWindowPreview.cpp` (playback,
proxies, thumbs), `MainWindowProject.cpp` (guardado, export, undo) y
`MainWindowImport.cpp` (import y drop a timeline). Leer por
símbolo, no de arriba abajo. Persistencia JSON está en `ProjectSession`;
playback/proxies en `PreviewController`.

Los cinco archivos más grandes: `TimelineWidget.cpp`, `MainWindow.cpp`,
`MainWindowPreview.cpp`, `MainWindowProject.cpp`, `CapturePanel.cpp`.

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

`~/.local/share/video-studio/` — `jobs/` (JSON), `recents.json`, `uploads/`, `exports/`, `proxies/`, `tmp/`. Proyectos: archivos `.vstudio`. Logs: `~/.local/state/video-studio/jobs.jsonl`.
