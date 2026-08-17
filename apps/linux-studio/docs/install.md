# Install — Arch / Fedora / Debian

## Arch

```bash
sudo pacman -S --needed qt6-base cmake ninja rust ffmpeg mpv pkgconf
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
sudo dnf install qt6-qtbase-devel cmake ninja-build rust cargo ffmpeg mpv pkgconf-pkg-config
cd apps/linux-studio && ./scripts/build-release.sh
```

## Debian / Ubuntu

```bash
sudo apt install qt6-base-dev cmake ninja-build cargo ffmpeg libmpv-dev pkg-config
cd apps/linux-studio && ./scripts/build-release.sh
```

## Flatpak

See `resources/flatpak/com.videostudio.LinuxStudio.yml`. Runtime includes Qt; app links Qt dynamically (LGPL).

## Doctor / smokes

```bash
./scripts/doctor.sh
./scripts/smoke-talking-head.sh
./scripts/smoke-long-clips.sh
```

Logs: `~/.local/state/video-studio/jobs.jsonl`

## LGPL Qt compliance

- Binary links `libQt6*.so` (dynamic).
- Source under `apps/linux-studio/` allows rebuild against a modified system Qt.
- Flatpak uses KDE Qt runtime; do not vendor static Qt.
