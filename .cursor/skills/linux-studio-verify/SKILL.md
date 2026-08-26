---
name: linux-studio-verify
description: Use before claiming a change to apps/linux-studio is done, or before a commit or PR - runs the build, formatters, CTest and Rust suites in the order that fails fastest.
---

# Verificar el Linux studio

Todo se ejecuta desde `apps/linux-studio`. El orden importa: primero lo que
falla en segundos, y solo después el build completo de dos minutos.

## 1. Formato (segundos)

```bash
cargo fmt --all --check
find src include tests \( -name '*.cpp' -o -name '*.h' \) -print0 \
  | xargs -0 clang-format --dry-run --Werror
```

Si `clang-format` no está, `pipx install 'clang-format==22.1.8'`. La versión
importa: la salida cambia entre majors y CI usa esa exacta.

## 2. Reglas que no se pueden automatizar aún

```bash
rg -n 'QColor\("#' src/ui --glob '!Theme.h'          # debe dar cero
rg -n "waitForFinished|waitForStarted|QEventLoop" src/ui src/preview
```

El segundo no da cero: hay ocho usos legítimos, todos en hilos de trabajo, en
`CaptureBackend.cpp`, `TimelineMediaCache.cpp` y `CapturePreviewFrame.cpp`.
Una coincidencia en cualquier otro archivo es una congelación de la ventana.
El detalle está en `.cursor/rules/linux-studio-ui-thread.mdc`.

Si el cambio añadió una función al FFI, comprobar que está en los tres sitios:

```bash
rg -n "studio_engine_<nombre>" include src/engine crates
```

## 3. Lint de Rust (~30 s en caliente)

```bash
cargo clippy --workspace --all-targets -- -D warnings
```

## 4. Build y tests

```bash
./scripts/build-release.sh   # binario
cd build-release && ninja     # los targets de test no los construye el script
ctest --output-on-failure
```

`ctest` necesita `QT_QPA_PLATFORM=offscreen` si no hay display.

Para los tests de Rust completos, `./scripts/build-release.sh --test`, que
antes limpia procesos de ffmpeg huérfanos de corridas anteriores. Sin ese
limpiado la suite puede colgarse.

## 5. Entorno (solo si el cambio toca captura, Automate o export)

```bash
./scripts/doctor.sh      # ffmpeg, whisper, opencv, encoder
./scripts/ci-smoke.sh    # smoke de talking-head y clips largos
```

## 6. Lo que ningún script cubre

Estas tres se comprueban a mano porque no hay test que las cace:

- La ventana repinta mientras un diálogo del portal de captura está abierto.
- Los iconos se ven nítidos con la pantalla escalada (`QT_SCALE_FACTOR=2`).
- Tabular por el timeline y los toggles muestra anillo de foco visible.

## Qué informar

Pegar la salida real de `ctest` y del build. Un "compila y pasa" sin la salida
no es verificación: los tests de CTest tardan 0,15 s, no hay excusa para no
haberlos corrido.
