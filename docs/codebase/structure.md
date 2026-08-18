# Codebase structure

Esta rama (`feat/linux-native-studio`) es **solo** el studio nativo. El monorepo web (Next.js, worker, MCP, `packages/*`) está en `main`.

## Layout

```text
video-studio/
  apps/
    linux-studio/          # Qt 6 C++ + Rust (producto de esta rama)
      CMakeLists.txt
      Cargo.toml
      src/ui/              # shell NLE (ProjectSession JSON, PreviewController)
      src/engine/          # EngineBridge (C++ ↔ Rust)
      src/preview/         # MpvWidget (libmpv)
      crates/
        studio-domain/
        studio-db/         # SQLite local
        studio-engine/     # engine.rs, jobs.rs, pipeline.rs, ffi.rs, sidecars.rs
      include/             # studio_engine.h (C ABI)
      resources/           # QSS, iconos, Flatpak
      python/              # sidecars Whisper / OpenCV
      scripts/             # build, doctor, smokes
  docs/                    # índice Linux (README, stack/, codebase/); resto = archivo web
  README.md
```

## Dependency direction

```text
video-studio (Qt)
  └── EngineBridge ──► libstudio_engine.so
        ├── studio-engine ──► studio-domain
        └── studio-db     ──► studio-domain
```

Preview (libmpv) no pasa por el engine. Sidecars Python los lanza el engine, no el hilo UI.

## Naming

- Widgets Qt: `PascalCase.cpp` / `.h`
- Crates Rust: `studio-*`, módulos `snake_case.rs`
- Scripts: `kebab-case.sh`

## Storage

Datos de usuario: `~/.local/share/video-studio/`. No usar `storage/` de la raíz (era del stack web; ya no está en esta rama).
