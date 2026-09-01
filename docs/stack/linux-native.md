# Linux native Video Studio

Offline desktop app: **Qt 6 C++** UI + **Rust** engine. Product loop: [product-identity.md](product-identity.md). This branch does not contain the Next.js web app (`main`).

Chrome tokens and product contract: [ux-honesty.md](ux-honesty.md) (`src/ui/Theme.h` + `resources/theme.qss`). Code practices / layers: [linux-studio-code-practices.md](linux-studio-code-practices.md). Distro packages: [install.md](../../apps/linux-studio/docs/install.md).

## Build (Arch / Fedora / Debian)

Dependencies (examples):

- Arch: `qt6-base qt6-svg qt6-tools cmake ninja rust ffmpeg mpv pkgconf`
- Fedora: `qt6-qtbase-devel qt6-qtsvg-devel cmake ninja-build rust cargo ffmpeg mpv pkgconf-pkg-config`
- Debian/Ubuntu: `qt6-base-dev libqt6svg6-dev cmake ninja-build cargo ffmpeg libmpv-dev pkg-config`

```bash
cd apps/linux-studio
chmod +x scripts/build-release.sh
./scripts/build-release.sh
./build-release/video-studio
```

Data: `~/.local/share/video-studio/` (jobs JSON, recents). Proyectos: `*.vstudio`.  
Logs: `~/.local/state/video-studio/jobs.jsonl`

API local (n8n): [n8n-local.md](../../apps/linux-studio/docs/n8n-local.md) — `video-studio-daemon` en `127.0.0.1:9473` (loopback + Bearer; body 64 MiB; masters de export bajo `data_root`). Threat model: [linux-studio-security-design](../superpowers/specs/2026-08-20-linux-studio-security-design.md).

## Doctor y smokes

```bash
./scripts/doctor.sh
./scripts/setup-sidecars.sh   # venv: faster-whisper + opencv + bed.mp3
./scripts/smoke-talking-head.sh   # Automate A
./scripts/smoke-long-clips.sh     # Automate C (review + resume)
./scripts/smoke-api-local.sh      # daemon HTTP (n8n)
```

Sidecars Python: `./scripts/setup-sidecars.sh` crea `~/.local/share/video-studio/venv` (Arch PEP 668). Whisper es necesario para presets ASR; OpenCV mejora `auto-zoom`. First-run en la app ofrece instalar sidecars.

Ayuda → Doctor (entorno) inside the app shows the same checks.

## Performance SLA

| Metric | Target |
|--------|--------|
| Scrub UI (proxy 540p) | ≥30 fps compositing |
| Main thread jank | ≤16 ms (no heavy work on UI thread) |
| Large masters (~10 GB) | Edit/play on 540p proxy; clip.path rebinds when proxy lands; sequence base layer is libmpv |
| Export | VAAPI/NVENC if available; else libx264 |
| Import | hardlink → symlink → copy; proxies async |

### Checklist post-P0 (manual)

1. Timeline play with 5+ clips: no freeze on first paint; `TimelineWidget::paintEvent took … ms` warnings should be rare (rate-limited if >16 ms).
2. Scrub on a ready 540p proxy: playback/scrub feels ≥30 fps.
3. Drop asset from library: drop preview appears immediately (duration may refine async); UI stays responsive.
4. Add clip without existing thumb: timeline stays responsive while thumb generates in background.
5. Automate silence-cut / doctor: with VAAPI/NVENC, stderr shows `silence_cut_video encoder=h264_…`; without HW, `libx264`.

### Backlog P1/P2 (not in P0)

- Multi-worker job queue (sigue un líder FFmpeg: `worker.lock`).

Done (2026-08-27 auditoría): reclaim de jobs `running` huérfanos; cancel por `job_id`; timeouts Automate proporcionales; export falla si falta un clip; concat filter-graph con encoders HW; captura con mic + honesty de cámara; look/máscara en compositor de Secuencia; mix de hasta 3 +A en preview; PiP export con filtros/rango; slider `mix.music` + undo de composición; concat `-c copy` si el corte es plano; silence-cut en paralelo (2–4); WAL `TRUNCATE` al idle/cierre; migrate v4 idempotente; proxy cooldown 45 s; `create_project` en `spawn_blocking`.

Done (2026-08-25): GET daemon handlers in `spawn_blocking`; multipart import streamed to disk (tmp cleaned up); LRU for `m_waveMem` (32 keys, same as filmstrips); title-anim preview skips span work when anim-in/out is off; background export sandboxed; extra +A fades/speed in export.

Done (2026-08-20 CapCut-lite P0/P1/P2 slice): proxy poll skips library rebuild when pending count unchanged; `ResourcesTab` disk scan async; SQLite indexes `jobs(status)`, `job_steps(job_id)`.

## Import policy

Never silently copy multi‑GB masters. Default import is a **reference** (path only). Copy into `media/` next to the `.vstudio` only when the user asks.

## LGPL compliance (Qt)

- Link **dynamically** to system or Flatpak Qt 6 (`libQt6Widgets.so`, etc.).
- Do not statically link Qt into the binary for distribution.
- Users may rebuild the UI against a modified Qt; sources are in `apps/linux-studio/`.
- Flatpak: `resources/flatpak/com.videostudio.LinuxStudio.yml` + KDE/Qt runtime.
- Desktop entry: `resources/video-studio.desktop`.
- Distro notes: `apps/linux-studio/docs/install.md`.

## Preview backend

**Chosen: libmpv.** Embed via `MpvWidget` inside `PreviewHost`; transport in `TransportBar`. Audio PipeWire. Scrub uses proxy ~540p when ready. In Sequence the base picture is that same file in libmpv; the compositor only covers it for xfade/PiP. See [ux-honesty.md](ux-honesty.md).

## Instalación usuario

```bash
./scripts/build-release.sh && ./scripts/install-user.sh
```

## CI / Release

`scripts/build-release.sh` runs `cargo test --release` and CMake Release. GitHub Actions: `.github/workflows/linux-studio.yml`.
