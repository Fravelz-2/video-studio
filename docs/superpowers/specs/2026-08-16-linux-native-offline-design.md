# Linux Native Offline Studio — design (2026-08-16)

## Goal

Native Linux NLE + Automate for **this** machine: max scrub/export performance, fully offline.
Web stack (`apps/web`) stays on `main`; this lives on `feat/linux-native-studio`.

## Stack (fixed)

| Layer | Choice | Notes |
|-------|--------|--------|
| UI | Qt 6 C++ (Widgets + OpenGL) | Dynamic link (LGPL) |
| Engine | Rust crates `studio-domain`, `studio-db`, `studio-engine` | C ABI → Qt |
| Preview | GStreamer **or** libmpv | Chosen in Phase 1 spike |
| Proxies | ~540p H.264 at import | Scrub never on 4K masters |
| Encode | FFmpeg VAAPI / NVENC → libx264 | StatusBar shows active encoder |
| ASR | faster-whisper Python sidecar | Never on UI thread |
| DB | SQLite WAL + `PRAGMA user_version` | `~/.local/share/video-studio/` |
| Capture | PipeWire / XDG Desktop Portal | Wayland-first |

**Rejected:** PySide6 / Electron / Tauri / embedded Next as primary UI.

## Performance SLA

1. Scrub with proxy ≥ **30 fps** UI compositing (ideal 60 Release).
2. No FFmpeg / Whisper / heavy DB on Qt main thread; >16 ms jank = bug.
3. Prefer HW encode; show encoder in StatusBar.
4. Mass import queues proxies in background; UI stays usable.

## Import policy (fixed)

1. **hardlink** master if same filesystem.
2. Else **symlink**.
3. **copy** only if user opts in or links fail.
4. Estimate disk before copy/proxy/export; warn if insufficient.
5. Clean `tmp/` on job end and app start.

## Preview spike (Phase 1)

Same 4K/proxy sample: seek p50/p95, HW decode, QWidget embed, CPU/GPU scrub 30s.
Winner only; loser discarded. Document decision below when measured.

**Decision (2026-08-16, this PC):** **libmpv**

Measured on 1080p master + 540p proxy (ffmpeg testsrc fixture):

| Backend | Proxy seek→frame p95 | Notes |
|---------|----------------------|--------|
| libmpv `--frames=1 --start=` | ~102 ms | HW `hwdec=auto`; trivial QOpenGLWidget embed; AO pipewire |
| GStreamer decodebin+appsink | failed (2s timeout, no sample) / no vah264dec | Heavier embed path |

Winner: lower reliable scrub latency + embed + audio stack. GStreamer not retained.

## LGPL Qt

Ship with **dynamic** Qt6. Document source offer / rebuild against system Qt in `docs/stack/linux-native.md`. Flatpak uses runtime Qt.

## KEEP / DROP / DEFER

See plan inventory: DROP cloud auth/R2/Neon; DEFER prompt-to-video, full FX bake, fine 3D mockups, MCP; KEEP Automate + NLE parity checklist (~92 items).

**3D mockups:** deferred — UI exposes 2D frames only (`MockupPanel`).

## Layout

```text
apps/linux-studio/
  CMakeLists.txt
  src/ui/ src/preview/ src/engine/
  crates/{studio-domain,studio-db,studio-engine}
  python/          # sidecars only
  resources/
```

## Phase commits

`chore(linux): …` / `feat(linux): phase-N …` on `feat/linux-native-studio`. No merge to `main` until Automate usable (0–3) or NLE parity (0–8).
