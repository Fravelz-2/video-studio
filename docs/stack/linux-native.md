# Linux native Video Studio

Offline desktop app: **Qt 6 C++** UI + **Rust** engine. This branch does not contain the Next.js web app (`main`).

## Build (Arch / Fedora / Debian)

Dependencies (examples):

- Arch: `qt6-base qt6-svg qt6-tools cmake ninja rust ffmpeg`
- Fedora: `qt6-qtbase-devel qt6-qtsvg-devel cmake ninja-build rust cargo ffmpeg`
- Debian/Ubuntu: `qt6-base-dev libqt6svg6-dev cmake ninja-build cargo ffmpeg`

```bash
cd apps/linux-studio
chmod +x scripts/build-release.sh
./scripts/build-release.sh
./build-release/video-studio
```

Data: `~/.local/share/video-studio/`  
Logs: `~/.local/state/video-studio/jobs.jsonl`

## Doctor y smokes

```bash
./scripts/doctor.sh
./scripts/setup-sidecars.sh   # venv: faster-whisper + opencv + bed.mp3
./scripts/smoke-talking-head.sh   # Automate A
./scripts/smoke-long-clips.sh     # Automate C (review + resume)
```

Sidecars Python: `./scripts/setup-sidecars.sh` crea `~/.local/share/video-studio/venv` (Arch PEP 668). Whisper es necesario para presets ASR; OpenCV mejora `auto-zoom`. First-run en la app ofrece instalar sidecars.

Ayuda → Doctor (entorno) inside the app shows the same checks.

## Performance SLA

| Metric | Target |
|--------|--------|
| Scrub UI (proxy 540p) | ≥30 fps compositing |
| Main thread jank | ≤16 ms (no heavy work on UI thread) |
| Export | VAAPI/NVENC if available; else libx264 |
| Import | hardlink → symlink → copy; proxies async |

## Import policy

Never silently copy multi‑GB masters. Prefer hardlink, then symlink, copy only when required or chosen.

## LGPL compliance (Qt)

- Link **dynamically** to system or Flatpak Qt 6 (`libQt6Widgets.so`, etc.).
- Do not statically link Qt into the binary for distribution.
- Users may rebuild the UI against a modified Qt; sources are in `apps/linux-studio/`.
- Flatpak: `resources/flatpak/com.videostudio.LinuxStudio.yml` + KDE/Qt runtime.
- Desktop entry: `resources/video-studio.desktop`.
- Distro notes: `apps/linux-studio/docs/install.md`.

## Preview backend

**Chosen: libmpv.** Embed via `MpvWidget` inside `PreviewHost`; transport in `TransportBar`. Audio PipeWire. Scrub uses proxy ~540p when ready.

## UI / design tokens

Tokens del chrome (valores fijos en Qt; no hay `globals.css` en esta rama):

| Token | Valor | Uso Qt |
|-------|-------|--------|
| `--panel` | `#121214` | `Theme::panel()`, QSS shell |
| `--panel-elevated` | `#1a1a1e` | Transport bar, inputs |
| `--accent` | `#a855f7` | Botones primarios, playhead |
| `--accent-soft` | `#3b1f5c` | Rail activo, clips video |
| `--audio` | `#22c55e` | Clips audio |
| `--border` | `#2a2a30` | Separadores 1px |

**Fuente:** Inter / Segoe UI / system-ui (QSS). Mono en timecodes: `QLabel#MonoLabel`.

**Layout defaults** (persistidos en `timeline_json.ui` al guardar proyecto):

| Región | Default | Rango |
|--------|---------|-------|
| Rail | 112px | fijo |
| Catálogo | 340px | 260–520 |
| Inspector | 300px | 240–480 |
| Timeline altura | 360px | 180–640 |
| Track row | 88px | fijo (paint) |

**Tema:** `resources/theme.qss` + `src/ui/Theme.h` (paint timeline/canvas/mpv).

## Chrome UI (origen del layout)

El shell Qt replica el chrome del editor web histórico (`main`). Mapa de regiones:

| Web | Qt |
|-----|-----|
| `StudioShell` | `MainWindow` + `QSplitter` horizontal/vertical |
| `ModuleNav` | `RailButton` + iconos SVG + Export accent |
| `AutomatePanel` | `AutomatePanel` + `SectionFrame` / `JobCardWidget` |
| `TimelinePanel` | `TimelineWidget` (labels sticky 144px) + toolbar toggle |
| `PreviewPlayer` | `PreviewHost` + `TransportBar` + `MpvWidget` + `CanvasOverlay` |
| `InspectorPanel` | `PanelHeader` + `InspectorPanel` |
| Captions / Elementos / … | `StudioSidePanels` |
| `StatusBar` | `StudioStatusBar` en `QStatusBar` |
| Tokens `globals.css` | `Theme.h` + `resources/theme.qss` |

## Checklist paridad visual (Qt)

- [x] Rail 112px con iconos Lucide-style + logo SVG
- [x] Rail 4 ítems (Auto / Editar / Subs / Captura); sin Foto/Mock
- [x] Tokens purple en timeline (clips, playhead diamante)
- [x] Transport bar con play/pause circular, skip ±5s, loop, velocidad
- [x] Automate: Recurso, Preset, Tarea activa (JobCard), historial; Revisión solo en clips
- [x] Drop zone dashed en catálogo y Automate (drop importa rutas)
- [x] Splitters redimensionables con persistencia en proyecto
- [x] Status bar segmentada (proyecto, guardado, tareas, encoder, proxies)
- [x] Focus outline accent en controles (incl. QToolButton e IconButton)
- [x] Copy de chrome en español (Iman, Subtítulos, Codificador, Línea de tiempo)
- [x] Timeline 2 pistas (Vídeo + Audio); sin Superposición/Música vacías
- [ ] Tema claro (defer)
- [x] Thumbnails reales en catálogo (icono por proxy/master por ahora)
- [ ] Geist embebido (Inter fallback)

UX contract: `docs/superpowers/specs/2026-08-18-linux-studio-ux-honesty.md` (delta de `2026-08-17-linux-studio-ux-design.md`).

## Instalación usuario

```bash
./scripts/build-release.sh && ./scripts/install-user.sh
```

## CI / Release

`scripts/build-release.sh` runs `cargo test --release` and CMake Release. GitHub Actions: `.github/workflows/linux-studio.yml`.
