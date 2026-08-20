# Install — Arch / Fedora / Debian

## Arch

```bash
sudo pacman -S --needed qt6-base qt6-svg cmake ninja rust ffmpeg mpv pkgconf
cd apps/linux-studio && ./scripts/build-release.sh
./scripts/install-user.sh   # menú de aplicaciones (~/.local)
```

Opcional (sistema):

```bash
sudo install -Dm755 build-release/video-studio /usr/local/bin/video-studio
sudo install -Dm644 resources/video-studio.desktop /usr/local/share/applications/video-studio.desktop
```

## Fedora

```bash
sudo dnf install qt6-qtbase-devel qt6-qtsvg-devel cmake ninja-build rust cargo ffmpeg mpv pkgconf-pkg-config
cd apps/linux-studio && ./scripts/build-release.sh
```

## Debian / Ubuntu

```bash
sudo apt install qt6-base-dev libqt6svg6-dev cmake ninja-build cargo ffmpeg libmpv-dev pkg-config
cd apps/linux-studio && ./scripts/build-release.sh
```

## Flatpak

See `resources/flatpak/com.videostudio.LinuxStudio.yml`. Runtime includes Qt; app links Qt dynamically (LGPL).

## Doctor / smokes

```bash
./scripts/doctor.sh
./scripts/setup-sidecars.sh   # Whisper + OpenCV (opcional)
./scripts/smoke-talking-head.sh
./scripts/smoke-long-clips.sh
./scripts/smoke-api-local.sh  # daemon HTTP para n8n
```

API local (n8n): tras `install-user.sh`, `systemctl --user enable --now video-studio-daemon.socket`. Ver [n8n-local.md](n8n-local.md).

### Sidecars (ASR, face detect)

En Arch `pip --user` está bloqueado (PEP 668). Usa el script, que crea un venv en `~/.local/share/video-studio/venv`:

```bash
./scripts/setup-sidecars.sh
```

Presets con transcripción (`captions-only`, `talking-head-*`, `podcast-clips`) requieren `faster-whisper`.

### Captura de pantalla (Wayland)

Backends soportados (en orden):

1. `wf-recorder` — `-f <path>` (stop con SIGTERM)
2. `wl-screenrec` — `-f <path>`
3. `gpu-screen-recorder` — `-w screen -o <path>`
4. `ffmpeg` + PipeWire — solo si el binario incluye el demuxer `pipewire`
5. `ffmpeg` + x11grab — sesión X11
6. Portal `xdg-desktop-portal` + GStreamer (`pipewiresrc`) — último recurso en Wayland

Arch ffmpeg de extra **no** trae `-f pipewire`. En Sway: `sudo pacman -S wf-recorder`.

Logs: `~/.local/state/video-studio/jobs.jsonl`

## LGPL Qt compliance

- Binary links `libQt6*.so` (dynamic).
- Source under `apps/linux-studio/` allows rebuild against a modified system Qt.
- Flatpak uses KDE Qt runtime; do not vendor static Qt.
