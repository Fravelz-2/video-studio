# Linux Studio — Plan de completado

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Llevar `apps/linux-studio` de shell funcional + Automate A/C básico a un NLE offline usable a diario: Automate confiable (Talking Head + Long→clips), timeline manual sólido, export con paridad preview razonable, empaquetado instalable.

**Architecture:** Qt 6 C++ (UI, libmpv preview, OpenGL canvas overlay) + Rust engine (`studio-domain`, `studio-db`, `studio-engine`) vía C ABI (`EngineBridge`). Todo trabajo pesado (FFmpeg, Whisper, proxies) fuera del hilo UI. Datos en `~/.local/share/video-studio/`.

**Tech Stack:** Qt 6 Widgets, libmpv, Rust/SQLite WAL, FFmpeg (VAAPI/NVENC/libx264), faster-whisper + OpenCV sidecars Python.

## Global Constraints

- Rama activa: **`feat/linux-native-studio`** — no mezclar en `main` ni tocar `apps/web/` salvo petición explícita.
- Qt **dynamic link** (LGPL); Flatpak usa runtime KDE/Qt.
- Import: hardlink → symlink → copy (nunca copia silenciosa multi‑GB).
- Preview scrub usa **proxy ~540p**; masters 4K no en scrub.
- SLA: scrub UI ≥30 fps; jank UI >16 ms = bug; encode HW si disponible.
- **DROP:** cloud auth, R2, Neon, Stripe, Redis queue.
- **DEFER:** prompt-to-video, mockups 3D GLB, tema claro, MCP, FX bake completo tipo web Studio.

---

## Inventario — qué ya existe (2026-08-17)

| Área | Estado | Archivos clave |
|------|--------|----------------|
| Shell + tema | ✅ Rail, splitters, QSS, tokens `Theme.h` | `MainWindow.*`, `theme.qss` |
| Preview | ✅ libmpv embed + transport | `MpvWidget.*`, `PreviewHost.*`, `TransportBar.*` |
| Catálogo | ✅ Import, drop zone, búsqueda, filas | `MediaLibraryPanel.*`, `MediaAssetRowWidget.*` |
| Proxies | ✅ Async ~540p, contador status bar | `lib.rs` `spawn_proxy`, `pollProxies` |
| Automate A/C | ✅ Presets, jobs, retry, review gate | `AutomatePanel.*`, `PresetId` en `studio-domain` |
| Engine pipeline | ✅ probe→silence→transcribe→fit→burn→export… | `lib.rs` `process_one_job`, `clips.rs`, `steps.rs` |
| Timeline básico | ✅ Clips, razor, trim, undo, markers, snap | `TimelineWidget.*` |
| Canvas overlay | ⚠️ 2D drag/resize, sin keyframes | `CanvasOverlay.*` |
| Inspector | ⚠️ Transform/text/gain/effects list (sin FX reales) | `InspectorPanel.*` |
| Export timeline | ⚠️ Concat track 0 only, sin canvas/look | `export_timeline` en `lib.rs`, `ExportWorker.*` |
| Captura | ⚠️ wf-recorder / gpu-screen-recorder / pipewire | `CapturePanel.*` |
| Proyectos | ✅ CRUD SQLite, persist layout en timeline JSON | `ProjectsDialog.*`, `studio-db` |
| Ops | ✅ doctor, smokes, CI Ubuntu, install-user | `scripts/*`, `.github/workflows/linux-studio.yml` |
| Cambios locales | ⚠️ ~60 archivos sin commit (UI refactor grande) | git status actual |

**Criterio de “completado” v1:** usuario puede (1) importar talking-head 20 min, (2) procesar preset A en <15 min con Whisper local, (3) abrir resultado en editor, (4) ajustar cortes/captions, (5) exportar MP4 9:16/16:9 con captions, (6) instalar vía Flatpak o `install-user.sh`, sin crashes en preview 30 min.

---

## Fase 0 — Consolidar base (1–2 días)

Objetivo: árbol limpio, CI verde, smokes pasan en máquina dev.

### Task 0.1: Commit del refactor UI actual

**Files:** todos los `??` y `M` en `apps/linux-studio/` + `.github/workflows/linux-studio.yml` + `docs/stack/linux-native.md`

- [ ] Ejecutar `./scripts/build-release.sh` — debe terminar sin error
- [ ] Ejecutar `./scripts/doctor.sh` — ffmpeg, ffprobe, mpv OK
- [ ] Ejecutar `./scripts/smoke-talking-head.sh` y `./scripts/smoke-long-clips.sh`
- [ ] Commit en `feat/linux-native-studio`: `feat(linux): ui shell parity and export worker`

### Task 0.2: Endurecer CI

**Files:**
- Modify: `.github/workflows/linux-studio.yml`
- Create: `apps/linux-studio/scripts/ci-smoke.sh`

- [x] Añadir paso post-build: `cargo test --release -p studio-engine`
- [x] Añadir `./scripts/ci-smoke.sh` (talking-head + long-clips sin sidecars opcionales)
- [x] Fallar CI si `build-release/video-studio` no existe o tests Rust fallan

**Acceptance:** push a rama dispara workflow verde.

---

## Fase 1 — Automate production-ready (A + C) (1–2 semanas)

Objetivo: presets `talking-head-short` y `long-highlights` confiables para uso real; métricas TTFPS.

### Task 1.1: ASR y SRT de calidad

**Files:**
- Modify: `crates/studio-engine/src/steps.rs` — `transcribe_sidecar`
- Modify: `crates/studio-engine/src/clips.rs` — renombrar/documentar `write_srt_stub` → `words_to_srt`
- Modify: `python/transcribe.py`
- Test: `crates/studio-engine/tests/` (nuevo `asr_srt.rs`)

- [x] Test: fixture produce cues SRT (`words_to_srt_cues`)
- [x] Sidecar: modelo `small` por defecto, env `WHISPER_MODEL` override (ya en transcribe.py)
- [x] SRT: cues ≤3 s, max 8 palabras (`words_to_srt`)
- [x] UI: `AutomatePanel` muestra warning si doctor whisper=false (ya existía)

**Interfaces:**
- Produces: `steps::transcribe_sidecar(path, lang, script) -> serde_json::Value` con `{words:[{start,end,text}]}`

### Task 1.2: Fit vertical con detección de cara

**Files:**
- Modify: `crates/studio-engine/src/clips.rs` — `fit_vertical`
- Modify: `python/detect_face.py`
- Modify: `steps.rs` o `clips.rs` — pasar `_faceX` a auto-zoom

- [x] `fit_vertical`: OpenCV Haar → crop 9:16 centrado en cara; fallback centro
- [x] Guardar `face_x` en `work/face.json` para `auto-zoom`
- [ ] Test integración: fixture con video testsrc produce MP4 vertical 1080×1920

### Task 1.3: Auto-zoom real (no solo `light_zoom`)

**Files:**
- Modify: `clips.rs` — `light_zoom` → `auto_zoom_face` leyendo `face.json`
- Modify: preset step order ya correcto en `PresetId::TalkingHeadShort`

- [x] Keyframes suaves de scale/pan (`light_zoom` reutiliza `face.json`)
- [x] Fallback a detección inline si OpenCV no disponible

### Task 1.4: Pack export y rehidratación

**Files:**
- Modify: `AutomatePanel.cpp` — `onExportSelected`, `packReady`
- Modify: `MainWindow.cpp` — `onHydrateCaptions`, `onAddResultPath`
- Modify: `lib.rs` — step `export` zip contents

- [ ] ZIP siempre: mp4 + srt (si hay) + jpg thumb + copy.json
- [ ] Botón “Abrir en editor”: importa export, añade a timeline, carga captions en `StudioSidePanels`
- [ ] Job rehydrate al refrescar lista (`studio_engine_list_jobs_json`)

### Task 1.5: Long highlights — review gate completo

**Files:**
- Modify: `AutomatePanel.cpp` — review clips UI
- Modify: `lib.rs` — `resume_job` con `clips_json`
- Modify: `clips.rs` — `clip-batch` post-review

- [ ] In/out spinboxes persisten en `clips_json`
- [ ] Keep/discard por clip; export selected genera ZIP `clip-N.mp4`
- [ ] Smoke `smoke-long-clips.sh` cubre review + resume

### Task 1.6: Métricas TTFPS

**Files:**
- Modify: `lib.rs` — `append_job_log`, result JSON
- Modify: `StudioStatusBar.cpp` — mostrar último TTFPS

- [x] `result.stats.ttfpsSec` en job done
- [x] Log JSONL en `~/.local/state/video-studio/jobs.jsonl` (campo `ttfpsSec`)
- [x] Tooltip TTFPS en lista de jobs (`AutomatePanel`)

**Acceptance Fase 1:** `./scripts/smoke-talking-head.sh` + manual 5 min talking-head ES → pack usable sin editar; long-form 30 min → ≥3 clips en review.

---

## Fase 2 — Timeline NLE core (2–3 semanas)

Objetivo: control manual comparable a P5–P6 del roadmap web.

### Task 2.1: Modelo multi-track

**Files:**
- Modify: `TimelineWidget.h` — tracks con tipo (video/audio/caption/overlay)
- Modify: `MainWindow.cpp` — `timelineJson` / `restoreTimeline`
- Modify: `studio-domain` — tipos track (opcional)

- [ ] Estructura: `{tracks:[{id,type,muted,locked}], clips:[{track,...}]}`
- [ ] Migración: proyectos viejos → track 0 video + track 1 audio
- [ ] Paint: filas por track, labels sticky (ya 144px)

### Task 2.2: Operaciones de edición

**Files:**
- Modify: `TimelineWidget.cpp`

- [ ] Ripple delete (Supr en clip seleccionado)
- [ ] Trim in/out arrastrando bordes (parcial — completar handles visuales)
- [ ] Split en playhead (razor ya existe — unificar shortcut `S`)
- [ ] Snapping a bordes de clip + playhead + markers (snap flag ya existe)

### Task 2.3: Linked A/V

**Files:**
- Modify: `MainWindow.cpp` — import crea par video+audio linked
- Modify: `TimelineWidget` — mover uno mueve el linked

- [ ] Campo `linkedId` en clip
- [ ] Toggle “Desvincular” en inspector contextual

### Task 2.4: Atajos y herramientas

**Files:**
- Modify: `MainWindow.cpp` — `setupHotkeys`
- Modify: toolbar timeline (select/razor/multi ya en UI)

- [ ] `Space` play/pause, `J/K/L` shuttle (opcional v1: solo space)
- [ ] `=` / `-` zoom timeline (wheel parcial — documentar)
- [ ] `?` diálogo de atajos (copiar lista de web `tools-catalog.md`)

### Task 2.5: Undo/redo global

**Files:**
- Modify: `MainWindow` — stack unificado timeline + canvas

- [ ] Undo incluye elementos canvas y captions text edit
- [ ] Menú Editar refleja `canUndo`/`canRedo` real

**Acceptance Fase 2:** editar 3 clips, ripple delete medio, split, guardar/reabrir proyecto conserva tracks y links.

---

## Fase 3 — Preview ↔ Export parity (2–4 semanas)

Objetivo: lo que se ve en preview (video + overlay + captions + mezcla) sale en export Studio.

### Task 3.1: Export timeline v2 — multi-track + audio mix

**Files:**
- Modify: `lib.rs` — `export_timeline`
- Modify: `encode.rs` — HW encoder en segmentos
- Modify: `ExportWorker.cpp`, `ExportDialog.h`

- [ ] FFmpeg filter_complex: concat video track + mezcla audio tracks con gains de `StudioSidePanels`
- [ ] Resoluciones: 1080 / 720 / 480 + aspect presets 16:9, 9:16, 1:1
- [ ] Usar HW encoder en export final (no solo libx264 en `export_clip`)

### Task 3.2: Canvas compositing en export

**Files:**
- Create: `crates/studio-engine/src/composite.rs`
- Modify: `export_timeline` — leer `elements[]` del timeline JSON

- [ ] Por frame o por segmento: overlay PNG/text vía FFmpeg `drawtext` / overlay filter
- [ ] Respetar rect normalizado (0–1) como `CanvasOverlay`
- [ ] Text elements: fuente Inter/system, tamaño proporcional

### Task 3.3: Burn captions desde editor

**Files:**
- Modify: `StudioSidePanels` ↔ `MainWindow` sync
- Modify: `export_timeline` — path captions_srt

- [ ] Export dialog checkbox “Quemar subtítulos”
- [ ] Estilo básico: fondo semi-opaco, posición inferior (match web v1)

### Task 3.4: Look básico (B/C/S composición)

**Files:**
- Modify: `InspectorPanel` — tab Color
- Modify: `composite.rs` — eq filter

- [ ] `composition.look`: brightness/contrast/saturation en export
- [ ] Preview: aplicar vía mpv `--vf=eq=...` cuando cambie look (opcional v1: solo export)

### Task 3.5: Efectos clip (subset)

**Files:**
- Modify: `InspectorPanel.cpp` — toggles conectados
- Modify: `composite.rs`

- [ ] v1 subset: blur, B/N, vignette (FFmpeg `boxblur`, `hue`, `vignette`)
- [ ] Persistir en timeline JSON `clip.effects[]`

**Acceptance Fase 3:** proyecto con 2 clips + título overlay + captions + bed music → export 9:16 1080p coincide visualmente con preview (±1 frame).

---

## Fase 4 — Biblioteca y proxies (1 semana)

### Task 4.1: Thumbnails reales

**Files:**
- Modify: `lib.rs` — generar thumb al import/proxy ready
- Modify: `MediaAssetRowWidget.cpp` — mostrar QPixmap
- DB: opcional columna `thumb_path` (schema v2 migration)

- [ ] Thumb 160×90 en `thumbs/{asset_id}.jpg`
- [ ] Placeholder icon por tipo mientras pending

### Task 4.2: Cola de proxies robusta

**Files:**
- Modify: `lib.rs` — `spawn_proxy`, worker thread pool (2 workers)

- [ ] No bloquear import si proxy falla — retry 3× con backoff
- [ ] StatusBar: “Proxies 2/5” con tooltip paths

### Task 4.3: Library scanner

**Files:**
- Modify: `LibraryScanner.cpp`, `ResourcesTab.cpp`

- [ ] Escanear `~/Videos` o carpeta usuario (configurable QSettings)
- [ ] Import rápido desde scanner sin duplicar si hardlink posible

**Acceptance Fase 4:** catálogo muestra thumbs; import 10 archivos UI responsive; scrub usa proxy automáticamente.

---

## Fase 5 — Captura y recursos (1 semana)

### Task 5.1: XDG Desktop Portal (Wayland)

**Files:**
- Modify: `CapturePanel.cpp`
- Create: `src/ui/PortalCapture.cpp` (opcional)

- [ ] Intentar `xdg-desktop-portal` ScreenCast antes de wf-recorder
- [ ] Fallback chain documentado en `docs/install.md`

### Task 5.2: Música y recursos

**Files:**
- Modify: `ResourcesTab.cpp`
- Modify: `setup-sidecars.sh`

- [ ] UI elegir bed music (file picker → copiar a `data_root/music/`)
- [ ] Pack royalty-free default en repo o descarga en install script

**Acceptance Fase 5:** grabar pantalla 10 s en Wayland Sway/KDE → asset en catálogo → proxy → preview.

---

## Fase 6 — Empaquetado y release (1 semana)

### Task 6.1: Flatpak validado

**Files:**
- Modify: `resources/flatpak/com.videostudio.LinuxStudio.yml`
- Create: `.github/workflows/linux-studio-flatpak.yml` (manual dispatch)

- [ ] Runtime Qt6 + FFmpeg + Python sidecars opcionales
- [ ] `flatpak-builder` local smoke
- [ ] Permisos: pipewire, dri, filesystem home

### Task 6.2: Metadatos release

**Files:**
- Modify: `resources/video-studio.desktop`
- Create: `apps/linux-studio/CHANGELOG.md`

- [ ] Version en `CMakeLists.txt` + `studio_engine_version()`
- [ ] GitHub Release con artifact `video-studio` + Flatpak bundle

### Task 6.3: install-user.sh pulido

**Files:**
- Modify: `scripts/install-user.sh`

- [ ] Instalar `.desktop`, icon hicolor, binary `~/.local/bin`
- [ ] Post-install: ejecutar doctor, sugerir setup-sidecars

**Acceptance Fase 6:** usuario nuevo en Arch sigue `install.md` → app en menú → doctor OK.

---

## Fase 7 — Performance y calidad (continuo, 1 semana dedicada)

### Task 7.1: Auditoría hilo UI

**Files:** todos los `EngineBridge` call sites, `ExportWorker`, `LibraryScanner`

- [ ] Ningún `Command::output` FFmpeg en main thread
- [ ] Jobs Rust en `QThread` o polling timer ≥500 ms
- [ ] Perfil Qt: `--profile` 30 s scrub → 0 frames >16 ms

### Task 7.2: Scrub benchmark

**Files:**
- Create: `scripts/bench-scrub.sh`
- Modify: `MpvWidget.cpp` — forzar proxy path cuando exista

- [ ] Script mide seek p50/p95 con proxy 540p
- [ ] Regresión CI opcional (solo log, no fail) si p95 >150 ms

### Task 7.3: Tests Rust ampliados

**Files:**
- Create: tests por step: silence-cut, fit-vertical, highlight-detect, export_timeline

- [ ] `cargo test --release` ≥15 tests
- [ ] Fixtures en `crates/studio-engine/tests/fixtures/`

**Acceptance Fase 7:** scrub 30 s sin jank visible; export 5 min clip no congela UI.

---

## Fase 8 — Polish UX (opcional, 1 semana)

### Task 8.1: Tema claro

**Files:** `theme.qss`, `Theme.h`, toggle en menú Ver

### Task 8.2: Geist / tipografía

**Files:** `resources/fonts/`, `resources.qrc`, QSS

### Task 8.3: Onboarding first-run

**Files:** `MainWindow` — QWizard doctor + sidecars

---

## DEFER (no incluir en v1)

| Item | Razón |
|------|--------|
| Prompt → video | Spec DEFER; calidad TTS/visuals |
| Mockups 3D GLB | Spec DEFER; `MockupPanel` 2D suficiente v1 |
| Keyframes / graph editor | Paridad web P7+; inspector diamonds después de export v2 |
| Transiciones / masks / LUTs | Requiere composite engine maduro |
| LLM copywriting | Heurística OK v1; opt-in cloud después |
| Redis / multi-user | Offline single-user |

---

## Priorización recomendada

```text
P0 ─ Fase 0 (consolidar)     ████░░░░░░  bloqueante
P1 ─ Fase 1 (Automate)       ██████████  valor producto
P2 ─ Fase 3.1–3.3 (export)   ████████░░  cierra loop edit→publish
P3 ─ Fase 2 (timeline)       ██████░░░░  control manual
P4 ─ Fase 4 (thumbs/proxy)   ████░░░░░░  UX daily
P5 ─ Fase 6 (packaging)      ████░░░░░░  distribución
P6 ─ Fase 5,7,8              ███░░░░░░░  hardening + polish
```

**Secuencia de sprints sugerida (4 semanas):**

| Semana | Entregable |
|--------|------------|
| 1 | Fase 0 + Task 1.1–1.2 |
| 2 | Fase 1 completa + smokes verdes |
| 3 | Fase 3.1–3.3 + Fase 2.1–2.2 |
| 4 | Fase 4 + Fase 6 + Fase 7.1 |

---

## Definition of Done — v1.0 offline

- [ ] `./scripts/build-release.sh && ./scripts/smoke-talking-head.sh && ./scripts/smoke-long-clips.sh` pasan
- [ ] CI GitHub Actions verde en PR a `feat/linux-native-studio`
- [ ] Talking-head 20 min → Short vertical <15 min (Whisper small, GPU encode si hay)
- [ ] Export timeline con captions + al menos 1 overlay texto
- [ ] Flatpak o install-user funcional en Arch
- [ ] Docs `linux-native.md` + `install.md` actualizados
- [ ] Sin regresiones: doctor, import policy, LGPL notes

---

## Self-review (spec coverage)

| Spec / doc | Task |
|------------|------|
| Performance SLA | 7.1, 7.2 |
| Import policy | ya OK; 4.2 retry |
| libmpv preview | OK; 7.2 proxy |
| Automate A | Fase 1 |
| Automate C | 1.5 |
| NLE P5 tools | Fase 2 |
| Export parity | Fase 3 |
| LGPL / Flatpak | Fase 6 |
| Visual checklist `linux-native.md` | 4.1, 8.x |

Gaps intencionales: prompt-to-video, 3D mockups, keyframes — DEFER table.
