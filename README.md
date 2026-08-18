# Video Studio (Linux)

App de escritorio **offline**: Qt 6 (C++) + engine Rust. Esta rama (`feat/linux-native-studio`) **no incluye** el stack web.

El editor Next.js, worker, MCP y paquetes TS viven en `main`.

## Quick start

```bash
cd apps/linux-studio
chmod +x scripts/build-release.sh
./scripts/build-release.sh
./build-release/video-studio
```

Dependencias (Arch): `qt6-base qt6-svg qt6-tools cmake ninja rust ffmpeg mpv pkgconf`. Detalle: [`docs/stack/linux-native.md`](docs/stack/linux-native.md).

Datos: `~/.local/share/video-studio/`  
Logs de jobs: `~/.local/state/video-studio/jobs.jsonl`

## Doctor y smokes

```bash
cd apps/linux-studio
./scripts/doctor.sh
./scripts/setup-sidecars.sh
./scripts/smoke-talking-head.sh
./scripts/smoke-long-clips.sh
```

## Docs

- Stack nativo: [`docs/stack/linux-native.md`](docs/stack/linux-native.md)
- Índice de producto: [`docs/README.md`](docs/README.md)
