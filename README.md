<h1 align="center">Video Studio</h1>

<p align="center">
  <img src="assets/readme-hero.png" alt="Video Studio, editor de vídeo en Linux" width="100%">
</p>

<p align="center">Editor de vídeo offline para Linux: graba, automatiza y pule en la línea de tiempo.</p>

Esta rama, `feat/linux-native-studio`, es la app de escritorio. El editor web vive en `main`.

<p align="center">
  <a href="https://github.com/FraVelz/video-studio/actions/workflows/linux-studio.yml"><img src="https://github.com/FraVelz/video-studio/actions/workflows/linux-studio.yml/badge.svg" alt="Estado de CI"></a>
</p>

<p align="center">
  <a href="https://skillicons.dev">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://skillicons.dev/icons?i=rust,cpp,python,linux,githubactions&theme=dark&perline=6">
      <source media="(prefers-color-scheme: light)" srcset="https://skillicons.dev/icons?i=rust,cpp,python,linux,githubactions&theme=light&perline=6">
      <img alt="Rust, C++, Python, Linux, GitHub Actions" src="https://skillicons.dev/icons?i=rust,cpp,python,linux,githubactions&perline=6">
    </picture>
  </a>
</p>

## Contenido

- [Características](#características)
- [Tecnologías](#tecnologías)
- [Inicio rápido](#inicio-rápido)
- [Uso](#uso)
- [Contribuir](#contribuir)
- [Licencia](#licencia)
- [Documentación](#documentación)

## Características

- Línea de tiempo con pistas, trim, marcadores y rango de exportación.
- Preview con libmpv. En modo secuencia, los huecos muestran el fondo de composición.
- Automate en local: silencios, talking head, clips de podcast y más.
- Captura de pantalla por PipeWire y el portal.
- Exportación con FFmpeg. Usa VAAPI o NVENC si existen; si no, libx264.
- Proyectos portables `.vstudio` y autoguardado cada 30 s.
- MCP local por stdin/stdout para Cursor, sin abrir un puerto.

## Tecnologías

- **Qt 6 y C++** — ventana, línea de tiempo y paneles.
- **Rust** — engine, almacén, daemon y servidor MCP.
- **libmpv** — preview de la secuencia.
- **FFmpeg** — proxies, exportación y trabajos de Automate.
- **Python** — sidecars de Whisper y OpenCV.
- **CMake y Ninja** — build del shell.

## Inicio rápido

En Arch:

```bash
sudo pacman -S --needed qt6-base qt6-svg qt6-tools cmake ninja rust ffmpeg mpv pkgconf
cd apps/linux-studio
chmod +x scripts/build-quick.sh
./scripts/build-quick.sh
./build-release/video-studio
```

> [!TIP]
> Para el día a día basta `./scripts/build-quick.sh`. `./scripts/build-release.sh --test` es el pase antes de un release.

> [!IMPORTANT]
> Sin Qt 6, Rust, CMake, Ninja, FFmpeg y libmpv el build no arranca. Paquetes de Fedora y Debian: [docs/stack/linux-native.md](docs/stack/linux-native.md).

Datos en `~/.local/share/video-studio/`. Logs de jobs en `~/.local/state/video-studio/jobs.jsonl`.

## Uso

Cierra la app antes de recompilar. Si el build se queda a medias:

```bash
cd apps/linux-studio
./scripts/kill-test-leaks.sh
```

MCP para Cursor (stdio, sin puerto):

```bash
cd apps/linux-studio
./scripts/video-studio-mcp.sh
```

El daemon HTTP de `127.0.0.1:9473` sigue siendo solo para n8n. Presets del MCP: `silence-only`, `captions-only`, `talking-head-short-mvp`, `talking-head-short`, `podcast-clips`, `long-highlights`.

Entorno y pruebas de Automate:

```bash
cd apps/linux-studio
./scripts/doctor.sh
./scripts/setup-sidecars.sh
./scripts/smoke-talking-head.sh
```

En la app, **Ayuda → Doctor** repite el mismo chequeo. Instalación en `$HOME/.local`: `./scripts/build-release.sh && ./scripts/install-user.sh`.

> [!NOTE]
> El editor Next.js no está en esta rama. Está en [`main`](https://github.com/FraVelz/video-studio/tree/main).

> [!WARNING]
> Si un `cargo test` se cuelga, deja ffmpeg o Python vivos. `./scripts/kill-test-leaks.sh` los corta. No lances otro build encima.

## Contribuir

Issues y pull requests en este repositorio. El CI de esta rama es [Linux Studio](https://github.com/FraVelz/video-studio/actions/workflows/linux-studio.yml).

## Licencia

El workspace de Rust declara `LGPL-3.0-or-later` en `apps/linux-studio/Cargo.toml`. Este repositorio no incluye un archivo `LICENSE`.

## Documentación

- [Índice](docs/README.md)
- [Identidad del producto](docs/stack/product-identity.md)
- [Stack nativo](docs/stack/linux-native.md)
- [Contrato de interfaz](docs/stack/ux-honesty.md)
- [App y MCP](apps/linux-studio/README.md)
