---
name: linux-studio-map
description: Use when editing the Linux native studio (apps/linux-studio, Qt, Rust engine, EngineBridge, FFI, Automate, timeline, mpv preview, export, capture) or when locating files instead of exploring docs/superpowers.
---

# Linux studio map

Mapa del NLE nativo: ~19,6k LOC C++ en 114 archivos más ~8,8k LOC Rust. Grep
dirigido gana a leer el árbol.

## Protocolo

1. Identificar la tarea en [map.md](map.md) → abrir solo esos archivos.
2. Si falta un símbolo: `rg` en `apps/linux-studio/` (excluir `build*`, `target`).
3. Cambiar ABI C: `include/studio_engine.h` + `EngineBridge.*` + `extern "C"` en `ffi.rs` en el mismo cambio.
4. UI habla con el engine **solo** vía `EngineBridge` (no `dlsym` / ABI directo desde paneles).
5. Nada que espere en `src/ui`: sin `QProcess::waitFor*` ni `QEventLoop::exec()`.
   Trabajo pesado por `StudioAsync.h`.
6. Verificar con la skill `linux-studio-verify` antes de dar algo por hecho.

## Prácticas

Antes de editar: [docs/stack/linux-studio-code-practices.md](../../../docs/stack/linux-studio-code-practices.md)
(además de [map.md](map.md)).

## No cargar

- `docs/superpowers/plans/`
- `build-debug/`, `target/`
- Specs antiguas salvo la que el usuario cite
