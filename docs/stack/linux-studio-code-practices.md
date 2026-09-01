# Linux Studio — prácticas de código

Contrato para agentes y humanos en `apps/linux-studio/`.
Producto: [product-identity.md](product-identity.md), [ux-honesty.md](ux-honesty.md). Build: [linux-native.md](linux-native.md).
Diseño: `docs/superpowers/specs/2026-08-20-linux-studio-code-practices-design.md`.

## Capas

| Capa | Path | Regla |
| --- | --- | --- |
| UI widgets | `src/ui`, `src/preview` | signals/paint/input; no FFmpeg/SQLite directo; nada que bloquee el hilo de UI |
| Controllers | `PreviewController`, `ProjectSession`, … | orquestan; no duplicar math de timeline |
| Puro C++ | `SequencePlayback.h`, `AutomateLabels.h`, `TimelineLane.h`, `TimelineMath.h`, `TimelineSnap.h`, `TimelineCoordinate.h`, `TimelineRange.h`, `EngineJson.h` | testeable sin Qt widgets/mpv |
| Bridge | `EngineBridge` + `studio_engine.h` | único ABI desde UI |
| Engine | `crates/studio-engine` | jobs/export/`.vstudio`; sin QWidget |
| Daemon | `crates/studio-daemon` | HTTP local; sin lógica NLE UI |

## Checklist por cambio

1. ¿La affordance ya existe en chrome? Si sí, implementar comportamiento real (no ocultar).
2. ¿Hay matemática/regla de dominio? Extraer a puro + test antes o junto al widget.
3. ¿Archivo UI > ~900 LOC? Preferir extracción antes de añadir más.
4. ¿Tocas ABI C? `studio_engine.h` + `EngineBridge` + `ffi.rs` juntos.
5. ¿Test? `ctest` target o `cargo test -p <crate>` para la frontera tocada.
6. Copy chrome en español; ids de código en inglés.
7. ¿Algo espera en `src/ui`? Fuera: `StudioAsync.h` para I/O, `DoctorCache.h`
   para estado del sistema, señales para D-Bus.
8. ¿Color o icono nuevo? `Theme.h` / `theme.qss` e `IconHelper`, nunca un hex
   literal ni un `QPixmap` a mano.
9. Antes de decir que está hecho: la skill `linux-studio-verify`.

## FFI

Todo símbolo nuevo:

1. `include/studio_engine.h`
2. `EngineBridge` método C++
3. `extern "C"` en `crates/studio-engine/src/ffi.rs`

Prohibido: `dlsym` ad-hoc desde paneles; JSON crudo sin Bridge salvo paths ya establecidos (`timeline` JSON via session).

## Anti-patrones

- Lógica de solape/lane/concat clocks dentro de `paintEvent` o slots de `MainWindow`.
- Trabajo derivado dentro de `paintEvent`: hashes, parseos o encolar generación
  de medios. `paintEvent` solo lee de RAM.
- Nuevo puente FFI paralelo a `EngineBridge`.
- God-file growth en `MainWindow.cpp` / `TimelineWidget.cpp` / `AutomatePanel.cpp`.
- Parsear a mano el JSON del engine repitiendo las claves: usar `EngineJson.h`.
- Features DEFER de ux-honesty “por parecer completo”.

## Estado (LOC)

Actualizar tras extracciones (`wc -l apps/linux-studio/src/ui/*.cpp | sort -n | tail`).

| Fecha | Tops (aprox.) |
| --- | --- |
| 2026-08-20 | `TimelineWidget.cpp` 1406 (input residual; Edit 440 + Paint 352), `MainWindowProject` 860, `MainWindow.cpp` 798, `AutomatePanel` 721. Meta ≤900 en MainWindow TUs cumplida; Timeline input queda como excepción documentada. |
| 2026-08-26 | `TimelineWidget.cpp` 1423, `MainWindowProject.cpp` 996, `MainWindow.cpp` 830, `MainWindowPreview.cpp` 821, `CapturePanel.cpp` 816, `AutomatePanel.cpp` 755. Total: 19,6k LOC C++ en 114 archivos, 8,8k Rust. `MainWindowProject` se pasó de 900 al volver el import asíncrono; `TimelineWidget` bajó snap y coordenadas a `TimelineSnap.h` / `TimelineCoordinate.h` con test, pero sigue siendo la excepción documentada. |
