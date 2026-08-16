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
Logs: `~/.local/state/video-studio/` (Phase 9+)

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
- Users may rebuild the UI against a modified Qt; object files / sources for the app are available from this repository (`apps/linux-studio/`).
- Flatpak: use the KDE/Qt runtime; document rebuild steps in Phase 9.

## Preview backend

**Chosen: libmpv** (Phase 1 spike on this machine). GStreamer discarded. Embed via `MpvWidget` (QOpenGLWidget + `mpv_render_context`); audio `ao=pipewire,pulse,alsa`. Scrub uses proxy ~540p when ready.

## CI / Release

`scripts/build-release.sh` runs `cargo test --release` and CMake Release. Wire the same script in branch CI when available.
