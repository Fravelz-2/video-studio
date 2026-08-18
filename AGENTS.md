# Video Studio — instrucciones para agentes

## Stack activo

Trabajo diario: **`apps/linux-studio/`** (Qt 6 C++ + Rust) en `feat/linux-native-studio`.

Esta rama **no contiene** el stack web. No reintroducir `apps/web/`, `packages/`, `apps/worker/` ni `apps/mcp/`.
No crear ramas salvo que el usuario lo pida.

## Ahorro de tokens

1. Antes de explorar, leer `.cursor/skills/linux-studio-map/SKILL.md` y luego `map.md`.
2. Abrir solo los archivos de esa tabla. No hacer listados recusivos del repo.
3. No leer `docs/superpowers/` (specs/plans históricas) salvo que el usuario las cite.
4. Stack Linux on-demand: `docs/stack/linux-native.md`. Contrato UX on-demand: `docs/stack/ux-honesty.md`.

## Puntos de entrada

| Capa | Dónde |
| --- | --- |
| Shell Qt | `apps/linux-studio/src/ui/MainWindow.cpp` |
| ABI C | `apps/linux-studio/include/studio_engine.h` |
| Puente | `apps/linux-studio/src/engine/EngineBridge.*` |
| FFI Rust | `apps/linux-studio/crates/studio-engine/src/ffi.rs` |
| Engine | `apps/linux-studio/crates/studio-engine/src/engine.rs` |
| Jobs | `apps/linux-studio/crates/studio-engine/src/jobs.rs` |
| Datos | `~/.local/share/video-studio/` (`studio.sqlite`) |

Cambio de ABI: `studio_engine.h` + `EngineBridge` + exports C en `ffi.rs` juntos.
