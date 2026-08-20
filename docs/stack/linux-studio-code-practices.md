# Linux Studio — prácticas de código

Contrato para agentes y humanos en `apps/linux-studio/`.
Producto: [ux-honesty.md](ux-honesty.md). Build: [linux-native.md](linux-native.md).
Diseño: `docs/superpowers/specs/2026-08-20-linux-studio-code-practices-design.md`.

## Capas

| Capa | Path | Regla |
| --- | --- | --- |
| UI widgets | `src/ui`, `src/preview` | signals/paint/input; no FFmpeg/SQLite directo |
| Controllers | `PreviewController`, `ProjectSession`, … | orquestan; no duplicar math de timeline |
| Puro C++ | `SequencePlayback.h`, `TimelineLane.h`, `TimelineMath.h` | testeable sin Qt widgets/mpv |
| Bridge | `EngineBridge` + `studio_engine.h` | único ABI desde UI |
| Engine | `crates/studio-engine` | jobs/export/db; sin QWidget |
| Daemon | `crates/studio-daemon` | HTTP local; sin lógica NLE UI |

## Checklist por cambio

1. ¿La affordance ya existe en chrome? Si sí, implementar comportamiento real (no ocultar).
2. ¿Hay matemática/regla de dominio? Extraer a puro + test antes o junto al widget.
3. ¿Archivo UI > ~900 LOC? Preferir extracción antes de añadir más.
4. ¿Tocas ABI C? `studio_engine.h` + `EngineBridge` + `ffi.rs` juntos.
5. ¿Test? `ctest` target o `cargo test -p <crate>` para la frontera tocada.
6. Copy chrome en español; ids de código en inglés.

## FFI

Todo símbolo nuevo:

1. `include/studio_engine.h`
2. `EngineBridge` método C++
3. `extern "C"` en `crates/studio-engine/src/ffi.rs`

Prohibido: `dlsym` ad-hoc desde paneles; JSON crudo sin Bridge salvo paths ya establecidos (`timeline` JSON via session).

## Anti-patrones

- Lógica de solape/lane/concat clocks dentro de `paintEvent` o slots de `MainWindow`.
- Nuevo puente FFI paralelo a `EngineBridge`.
- God-file growth en `MainWindow.cpp` / `TimelineWidget.cpp` / `AutomatePanel.cpp`.
- Features DEFER de ux-honesty “por parecer completo”.

## Estado (LOC)

Actualizar tras extracciones (`wc -l apps/linux-studio/src/ui/*.cpp | sort -n | tail`).

| Fecha | Tops (aprox.) |
| --- | --- |
| 2026-08-20 | `TimelineWidget.cpp` 1406 (input residual; Edit 440 + Paint 352), `MainWindowProject` 860, `MainWindow.cpp` 798, `AutomatePanel` 721. Meta ≤900 en MainWindow TUs cumplida; Timeline input queda como excepción documentada. |
