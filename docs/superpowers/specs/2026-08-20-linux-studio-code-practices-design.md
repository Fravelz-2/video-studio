# Linux Studio — prácticas de código (diseño)

**Fecha:** 2026-08-20  
**Alcance:** `apps/linux-studio/` (UI Qt → preview/timeline → FFI → engine Rust → daemon)  
**Riesgo:** moderado (extracciones sin cambiar comportamiento de usuario)  
**Contrato de producto:** `docs/stack/ux-honesty.md` (no se relaja)

## Objetivo

Dejar un **contrato de buenas prácticas** + **backlog ejecutable** para que el editor sea más fácil de cambiar sin romper UX honesty ni el ABI.

Éxito medible:

| Métrica | Hoy (aprox.) | Meta |
| --- | --- | --- |
| `MainWindow.cpp` | ~2459 LOC | ≤ ~900 LOC (resto en helpers/módulos) |
| `TimelineWidget.cpp` | ~2130 LOC | ≤ ~900 LOC paint/input/edit separados |
| Lógica de dominio UI | mezclada en widgets | headers/`vs::` o Rust testeables sin Qt/mpv |
| Tests C++ de lógica | 4 targets | + cobertura timeline math, concat clocks, lane resolve |
| ABI C | triple touch informal | checklist en mapa + skill; mismo PR siempre |

## Principios

1. **Honestidad de producto:** una affordance visible = comportamiento real (`ux-honesty.md`).
2. **Lógica pura primero:** matemáticas de timeline, clocks de secuencia, reglas de lane → funciones/`namespace vs` o Rust; widgets solo orquestan.
3. **Un archivo ≈ una responsabilidad;** meta suave UI `.cpp` &lt; ~800–900 LOC; excepciones documentadas en el mapa.
4. **ABI C atómico:** `include/studio_engine.h` + `EngineBridge.*` + `ffi.rs` en el mismo cambio.
5. **Sin stack web** en esta rama; **sin ramas nuevas** salvo petición explícita.
6. **YAGNI:** no introducir MVC/frameworks; extraer lo que ya existe (patrón `SequencePlayback.h`, `ProjectSession`, `PreviewController`, `TimelineLane`).
7. **Español en chrome** de producto; código e identificadores en inglés salvo copy UI.

## Capas y ownership

```
Chrome / paneles (Qt widgets)
  → Session / preview controllers (orquestación, sin paint)
  → Lógica pura (vs:: / TimelineLane / SequencePlayback)
  → EngineBridge (único puente C ABI desde UI)
  → studio-engine (Rust) → db / jobs / encode / composite
  → studio-daemon (HTTP local; no UI)
```

| Capa | Dueño | Puede | No puede |
| --- | --- | --- | --- |
| Widget UI | `src/ui/*`, `src/preview/*` | signals, paint, input | llamar FFmpeg/SQLite directo; reinterpretar ABI |
| Controllers | `PreviewController`, futuros extractos de MainWindow | estado de sesión preview/proyecto | lógica de solape/lane duplicada |
| Puro C++ | `SequencePlayback.h`, `TimelineLane.h`, futuros `TimelineMath.h` | funciones deterministas | Qt widgets, mpv, I/O |
| Bridge | `EngineBridge` | C ABI, QString↔JSON | reglas de NLE |
| Engine | `crates/studio-engine` | jobs, export, persistencia | saber de QWidget |
| Daemon | `crates/studio-daemon` | HTTP 127.0.0.1 / socket | lógica de timeline UI |

## Extracciones prioritarias (orden)

1. **Documento vivo** `docs/stack/linux-studio-code-practices.md` + enlace desde skill/mapa.
2. **Timeline math pura** (snap, clamp, source↔timeline time, overlap helpers) + tests — patrón `SequencePlayback`.
3. **`TimelineTypes.h`** — `TimelineClip` / `Track` / `Marker` / snapshots fuera de `TimelineWidget.h`.
4. **Partir `TimelineWidget`:** edit ops / paint / input (o al menos paint + edit).
5. **Partir `MainWindow`:** shell+menus; project I/O ya parcialmente en `ProjectSession`; preview/secuencia; import/export glue.
6. **FFI hygiene:** checklist + fallos de bridge con mensajes consistentes.
7. **Engine:** no big-bang; endurecer errores/`Result` en fronteras tocadas; tests Rust existentes primero.

## Fuera de alcance

- Rediseño CapCut / features nuevas de producto.
- Tema claro, compositor multi-clip WYSIWYG, keyframes.
- Migrar UI a otro toolkit.
- Refactor cosmético masivo (rename-all, format-only).

## Verificación

- `ctest` / targets en `apps/linux-studio/CMakeLists.txt` verdes.
- `cargo test` en crates tocados.
- Smoke manual: abrir proyecto, play secuencia, trim/split, export rango, Automate job card (según `ux-honesty.md`).
- Tras cada extracción: **mismo comportamiento**; diff debe ser mayormente moves.

## Entregables

1. Spec (este archivo).
2. Plan: `docs/superpowers/plans/2026-08-20-linux-studio-code-practices.md`.
3. Doc de prácticas en `docs/stack/`.
4. Actualización corta de `.cursor/skills/linux-studio-map/` (checklist).
5. PRs/tareas de extracción según el plan.
