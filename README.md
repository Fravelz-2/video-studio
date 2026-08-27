# Video Studio (Linux)

App de escritorio **offline**: Qt 6 (C++) + engine Rust. De la grabación al corte publicable: automatiza lo repetitivo, pule en la línea de tiempo. Esta rama (`feat/linux-native-studio`) **no incluye** el stack web.

El editor Next.js, worker, MCP y paquetes TS viven en `main`.

## Qué incluye

- Timeline NLE (pistas, trim, marcadores, rango de exportación)
- Preview con **libmpv** (modo secuencia: los huecos muestran el fondo de composición)
- Automate (silencios, podcast clips, talking head, …)
- Captura de pantalla (PipeWire / Portal)
- Exportación FFmpeg (VAAPI/NVENC si hay; si no, libx264); los huecos se rellenan con el fondo
- Autoguardado cada 30 s con recuperación si la sesión anterior no cerró bien

## Quick start

**Actualizar la app** (sin tests — lo normal al desarrollar):

```bash
cd apps/linux-studio
chmod +x scripts/build-quick.sh
./scripts/build-quick.sh
./build-release/video-studio
```

Cierra Video Studio y el daemon si el build se queda raro; luego `./scripts/kill-test-leaks.sh`.

**Build completo con tests** (antes de un release o PR):

```bash
cd apps/linux-studio
./scripts/build-release.sh --test
./build-release/video-studio
```

`build-release.sh` sin flags ya **no** corre tests (solo compila, como `build-quick.sh`).

```bash
cd apps/linux-studio
./scripts/build-quick.sh debug   # o: ./scripts/build-quick.sh release
./build-debug/video-studio
```

Dependencias (Arch): `qt6-base qt6-svg qt6-tools cmake ninja rust ffmpeg mpv pkgconf`.  
Otras distros y detalle: [`docs/stack/linux-native.md`](docs/stack/linux-native.md).

Datos: `~/.local/share/video-studio/`  
Logs de jobs: `~/.local/state/video-studio/jobs.jsonl`

## Tests

Los tests del engine lanzan ffmpeg/Python; van **en serie** (`.cargo/config.toml`) para evitar cuelgues.

```bash
cd apps/linux-studio
cargo test --release --workspace
ctest --test-dir build-debug   # tests C++ del timeline (opcional)
```

Si un `cargo test` se queda colgado o deja procesos zombi:

```bash
./scripts/kill-test-leaks.sh
```

CI local (sin sidecars pesados + smokes opcionales): `./scripts/ci-smoke.sh`

## Doctor y smokes

```bash
cd apps/linux-studio
./scripts/doctor.sh
./scripts/setup-sidecars.sh      # venv: faster-whisper, opencv, bed.mp3
./scripts/smoke-talking-head.sh  # Automate A
./scripts/smoke-long-clips.sh    # Automate C (review + resume)
./scripts/smoke-api-local.sh     # daemon HTTP (n8n)
```

En la app: **Ayuda → Doctor** muestra el mismo chequeo de entorno.

Instalación en `$HOME/.local`: `./scripts/build-release.sh && ./scripts/install-user.sh`

## Docs

- Identidad / loop: [`docs/stack/product-identity.md`](docs/stack/product-identity.md)
- Stack nativo: [`docs/stack/linux-native.md`](docs/stack/linux-native.md)
- Contrato UX / tokens: [`docs/stack/ux-honesty.md`](docs/stack/ux-honesty.md)
- Índice de producto: [`docs/README.md`](docs/README.md)
