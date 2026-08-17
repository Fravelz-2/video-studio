# Linux native Video Studio

Offline desktop app: **Qt 6 C++** UI + **Rust** engine. Not the Next.js web app.

## Build (Arch / Fedora / Debian)

Dependencies (examples):

- Arch: `qt6-base qt6-tools cmake ninja rust ffmpeg`
- Fedora: `qt6-qtbase-devel cmake ninja-build rust cargo ffmpeg`
- Debian/Ubuntu: `qt6-base-dev cmake ninja-build cargo ffmpeg`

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
./scripts/smoke-talking-head.sh   # Automate A
./scripts/smoke-long-clips.sh     # Automate C (review + resume)
```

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

**Chosen: libmpv.** Embed via `MpvWidget`; audio PipeWire. Scrub uses proxy ~540p when ready. Theme: `resources/theme.qss`.

## Mapa web → Qt

| Web | Qt |
|-----|-----|
| `StudioShell` | `MainWindow` + gaps + `StudioPanel` frames |
| `ModuleNav` | Rail botones ES + Export accent |
| `AutomatePanel` | `AutomatePanel` (presets, jobs, review) |
| `TimelinePanel` | `TimelineWidget` + toolbar |
| `PreviewPlayer` / `VideoCanvas` | `MpvWidget` + `CanvasOverlay` |
| `InspectorPanel` | `InspectorPanel` |
| Captions / Elements / … | `StudioSidePanels` |
| `StatusBar` | `QStatusBar` (encoder, dirty, job) |
| Tokens `globals.css` | `resources/theme.qss` |

## Instalación usuario

```bash
./scripts/build-release.sh && ./scripts/install-user.sh
```

## CI / Release

`scripts/build-release.sh` runs `cargo test --release` and CMake Release. Use the same script in branch CI.
