---
name: linux-studio-map
description: Use when editing the Linux native studio (apps/linux-studio, Qt, Rust engine, EngineBridge, FFI, Automate, timeline, mpv preview, export, capture) or when locating files instead of exploring docs/superpowers.
---

# Linux studio map

Mapa del NLE nativo. El código activo es ~11k LOC / ~70 archivos. Grep dirigido gana a leer el árbol.

## Protocolo

1. Identificar la tarea en [map.md](map.md) → abrir solo esos archivos.
2. Si falta un símbolo: `rg` en `apps/linux-studio/` (excluir `build*`, `target`).
3. Cambiar ABI C: `include/studio_engine.h` + `EngineBridge.*` + `extern "C"` en `ffi.rs` en el mismo cambio.
4. UI habla con el engine **solo** vía `EngineBridge` (no `dlsym` / ABI directo desde paneles).

## Prácticas

Antes de editar: [docs/stack/linux-studio-code-practices.md](../../../docs/stack/linux-studio-code-practices.md)
(además de [map.md](map.md)).

## No cargar

- `docs/superpowers/plans/`
- `build-debug/`, `target/`
- Specs antiguas salvo la que el usuario cite
