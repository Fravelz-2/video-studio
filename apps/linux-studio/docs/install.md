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
```

### Sidecars opcionales (ASR, face detect)

```bash
pip install --user -r python/requirements.txt
# o
./scripts/setup-sidecars.sh
```

Presets con transcripción (`captions-only`, `talking-head-*`, `podcast-clips`) requieren `faster-whisper`.

### Captura de pantalla (Wayland)

Backends soportados (en orden):

1. **xdg-desktop-portal** — requiere `xdg-desktop-portal` + backend de escritorio (`xdg-desktop-portal-gnome`, `-kde` o `-wlr`)
2. `wf-recorder` — `-f <path>`
3. `gpu-screen-recorder` — `-o <path>`
4. `ffmpeg -f pipewire` — solo con `XDG_SESSION_TYPE=wayland`

Arch: `sudo pacman -S xdg-desktop-portal wf-recorder` · Fedora: portal desde repos; `wf-recorder` en COPR o build manual.

Logs: `~/.local/state/video-studio/jobs.jsonl`

## LGPL Qt compliance

- Binary links `libQt6*.so` (dynamic).
- Source under `apps/linux-studio/` allows rebuild against a modified system Qt.
- Flatpak uses KDE Qt runtime; do not vendor static Qt.
