# Linux Studio code practices — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Contrato de buenas prácticas + extracciones moderadas (UI → preview/timeline → FFI → engine) sin cambiar comportamiento de usuario.

**Architecture:** Documentar ownership por capas; extraer lógica pura testeable (`vs::`); partir `MainWindow` / `TimelineWidget` por responsabilidad; endurecer disciplina ABI; no frameworks nuevos.

**Tech Stack:** Qt 6 C++17, libmpv, CMake/ctest, Rust (`studio-engine` / daemon), docs en `docs/stack/`

**Spec:** `docs/superpowers/specs/2026-08-20-linux-studio-code-practices-design.md`

## Global Constraints

- Rama activa: `feat/linux-native-studio`; no crear ramas salvo petición explícita.
- No reintroducir stack web (`apps/web`, pnpm, etc.).
- Producto: `docs/stack/ux-honesty.md` — una affordance = un comportamiento real.
- ABI C: mismo cambio en `include/studio_engine.h` + `EngineBridge.*` + `ffi.rs`.
- Extracciones = move + tests; **no** cambiar UX copy ni flujos.
- Meta suave: UI `.cpp` &lt; ~900 LOC; `MainWindow.cpp` y `TimelineWidget.cpp` priorizados.
- Commits solo cuando el usuario lo pida (o al cerrar cada task si el usuario autorizó commits del plan).

---

### Task 1: Documento vivo de prácticas + checklist en el mapa

**Files:**
- Create: `docs/stack/linux-studio-code-practices.md`
- Modify: `.cursor/skills/linux-studio-map/SKILL.md`
- Modify: `.cursor/skills/linux-studio-map/map.md` (fila “prácticas / límites”)
- Modify: `docs/stack/linux-native.md` (enlace corto al final o sección Docs)

**Interfaces:**
- Consumes: principios de la spec
- Produces: checklist que agentes deben leer antes de tocar UI/engine

- [ ] **Step 1: Escribir `docs/stack/linux-studio-code-practices.md`**

Contenido mínimo (secciones exactas):

```markdown
# Linux Studio — prácticas de código

Contrato para agentes y humanos en `apps/linux-studio/`.
Producto: [ux-honesty.md](ux-honesty.md). Build: [linux-native.md](linux-native.md).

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

## Anti-patrones

- Lógica de solape/lane/concat clocks dentro de `paintEvent` o slots de `MainWindow`.
- Nuevo puente FFI paralelo a `EngineBridge`.
- God-file growth en `MainWindow.cpp` / `TimelineWidget.cpp` / `AutomatePanel.cpp`.
- Features DEFER de ux-honesty “por parecer completo”.
```

- [ ] **Step 2: Enlazar desde el skill**

En `.cursor/skills/linux-studio-map/SKILL.md`, tras el protocolo, añadir:

```markdown
## Prácticas

Antes de editar: [docs/stack/linux-studio-code-practices.md](../../../docs/stack/linux-studio-code-practices.md)
(además de [map.md](map.md)).
```

- [ ] **Step 3: Fila en `map.md`**

En la tabla «Tarea → archivos», añadir:

```markdown
| Prácticas / límites de capas | `docs/stack/linux-studio-code-practices.md` |
```

- [ ] **Step 4: Verificar que los paths existen y el markdown renderiza**

Run: `test -f docs/stack/linux-studio-code-practices.md && rg -n "linux-studio-code-practices" .cursor/skills/linux-studio-map docs/stack`

Expected: hits en skill, map, y (opcional) `linux-native.md`.

- [ ] **Step 5: Commit** (si el usuario autorizó)

```bash
git add docs/stack/linux-studio-code-practices.md docs/stack/linux-native.md \
  .cursor/skills/linux-studio-map/SKILL.md .cursor/skills/linux-studio-map/map.md
git commit -F- <<'EOF'
docs: add linux-studio code practices contract

EOF
```

---

### Task 2: `TimelineMath.h` + tests (source/timeline clocks, clamp)

**Files:**
- Create: `apps/linux-studio/src/ui/TimelineMath.h`
- Create: `apps/linux-studio/tests/timeline_math_test.cpp`
- Modify: `apps/linux-studio/CMakeLists.txt` (add test target)
- Modify: `apps/linux-studio/src/ui/SequencePlayback.h` — **no duplicar**; `clipSourceEnd` / `timelineFromSource` pueden vivir en `TimelineMath` y `SequencePlayback` reexportar o moverse

**Interfaces:**
- Consumes: fórmulas ya en `SequencePlayback.h`
- Produces:

```cpp
namespace vs {
double clamp(double v, double lo, double hi);
double sourceSpanForTimeline(double timelineDuration, double speed);
double timelineDurationForSource(double sourceSpan, double speed);
// clipSourceEnd / timelineFromSource: mover aquí desde SequencePlayback
}
```

- [ ] **Step 1: Test que falla (header ausente)**

`tests/timeline_math_test.cpp` (mismo estilo que `sequence_playback_test.cpp`):

```cpp
#include "ui/TimelineMath.h"
#include <cstdio>

static int g_fails = 0;
static void expect(bool c, const char *m) {
  if (!c) { std::fprintf(stderr, "FAIL %s\n", m); ++g_fails; }
}
static void expectNear(double a, double b, double eps, const char *m) {
  expect((a > b ? a - b : b - a) <= eps, m);
}

int main() {
  expectNear(vs::clamp(5.0, 0.0, 3.0), 3.0, 1e-12, "clamp hi");
  expectNear(vs::sourceSpanForTimeline(4.0, 2.0), 8.0, 1e-12, "source span 2x");
  expectNear(vs::timelineDurationForSource(8.0, 2.0), 4.0, 1e-12, "timeline dur 2x");
  expectNear(vs::clipSourceEnd(1.0, 2.0, 0.5), 2.0, 1e-12, "source end 0.5x");
  if (g_fails) return 1;
  std::fprintf(stdout, "ok timeline_math_test\n");
  return 0;
}
```

- [ ] **Step 2: Añadir target CMake**

En `CMakeLists.txt` (junto a `sequence_playback_test`):

```cmake
add_executable(timeline_math_test tests/timeline_math_test.cpp)
target_include_directories(timeline_math_test PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/src)
add_test(NAME timeline_math_test COMMAND timeline_math_test)
```

- [ ] **Step 3: Implementar `TimelineMath.h`**

```cpp
#pragma once
namespace vs {
inline double clamp(double v, double lo, double hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}
inline double safeSpeed(double speed) { return speed > 0.01 ? speed : 1.0; }
inline double sourceSpanForTimeline(double timelineDuration, double speed) {
  return timelineDuration * safeSpeed(speed);
}
inline double timelineDurationForSource(double sourceSpan, double speed) {
  return sourceSpan / safeSpeed(speed);
}
inline double clipSourceEnd(double sourceIn, double duration, double speed) {
  return sourceIn + sourceSpanForTimeline(duration, speed);
}
inline double timelineFromSource(double clipStart, double sourceIn, double sourcePos,
                                 double speed) {
  return clipStart + (sourcePos - sourceIn) / safeSpeed(speed);
}
} // namespace vs
```

- [ ] **Step 4: Actualizar `SequencePlayback.h` para incluir/delegar a `TimelineMath.h`** (evitar dos copias de `clipSourceEnd`).

- [ ] **Step 5: Correr tests**

```bash
cmake --build build-debug --target timeline_math_test sequence_playback_test
ctest --test-dir build-debug -R 'timeline_math|sequence_playback' --output-on-failure
```

Expected: PASS.

- [ ] **Step 6: Commit** (si autorizado)

```bash
git add apps/linux-studio/src/ui/TimelineMath.h \
  apps/linux-studio/src/ui/SequencePlayback.h \
  apps/linux-studio/tests/timeline_math_test.cpp \
  apps/linux-studio/CMakeLists.txt
git commit -F- <<'EOF'
refactor(ui): extract TimelineMath with unit tests

EOF
```

---

### Task 3: Extraer `TimelineTypes.h` (structs fuera del widget)

**Files:**
- Create: `apps/linux-studio/src/ui/TimelineTypes.h`
- Modify: `apps/linux-studio/src/ui/TimelineWidget.h` (include + quitar structs)
- Modify: includes en `MainWindow.*`, `InspectorPanel.*`, `MotionPanel.*`, `ProjectSession.*`, `TimelineMediaCache.*`, tests que usen `TimelineClip`

**Interfaces:**
- Consumes: structs actuales en `TimelineWidget.h` (`TimelineTrack`, `ClipMask`, `ClipSpherical`, `TimelineClip`, `TimelineMarker`, `TimelineEditSnapshot`)
- Produces: mismos tipos en `TimelineTypes.h`; `TimelineWidget.h` solo declara la clase

- [ ] **Step 1: Mover structs verbatim a `TimelineTypes.h`** con includes necesarios (`QString`, `QStringList`, `QVector`, `QRectF`).

- [ ] **Step 2: `TimelineWidget.h` pasa a `#include "ui/TimelineTypes.h"`**.

- [ ] **Step 3: Compilar**

```bash
cmake --build build-debug --target video-studio
```

Expected: success; fix includes rotos uno a uno.

- [ ] **Step 4: Correr tests timeline existentes**

```bash
ctest --test-dir build-debug -R 'timeline_' --output-on-failure
```

- [ ] **Step 5: Commit** (si autorizado)

```bash
git commit -F- <<'EOF'
refactor(ui): move timeline structs to TimelineTypes.h

EOF
```

---

### Task 4: Extraer operaciones de edición de timeline (sin paint)

**Files:**
- Create: `apps/linux-studio/src/ui/TimelineEdit.cpp`
- Create: `apps/linux-studio/src/ui/TimelineEdit.h` **o** métodos free en `namespace vs` si no necesitan `this` — preferir **clase interna / archivo de implementación parcial**: mover cuerpos de `applyRazor`, `rippleDeleteSelected`, `linkSelected`, `unlinkSelected`, `trimClipEdges`, `pushUndo`/`applySnapshot` a `TimelineWidget_Edit.cpp` (mismo class, split TU) **si** el proyecto acepta multi-TU por clase; **si no**, `TimelineModel` con `QVector<TimelineClip>&`.

**Decisión fijada:** usar **segundo TU de la misma clase** (patrón Qt común):

- `TimelineWidget.cpp` — paint + input + layout geometry
- `TimelineWidgetEdit.cpp` — undo/razor/ripple/link/speed/effects/work area mutations

**Files (fijados):**
- Create: `apps/linux-studio/src/ui/TimelineWidgetEdit.cpp`
- Modify: `apps/linux-studio/CMakeLists.txt` (añadir el `.cpp`)
- Modify: `apps/linux-studio/src/ui/TimelineWidget.cpp` (borrar métodos movidos; dejar declaraciones en `.h`)

**Interfaces:**
- Consumes: API pública existente de `TimelineWidget`
- Produces: mismos símbolos; LOC de `TimelineWidget.cpp` baja de forma medible

- [ ] **Step 1: Listar métodos a mover** (mínimo):

`pushUndo`, `applySnapshot`, `clearEditHistory`, `undo`, `redo`, `applyRazor`, `splitAtPlayhead`, `rippleDeleteSelected`, `linkSelected`, `unlinkSelected`, `trimClipEdges`, `toggleClipEffect`, `setSelectedClipTransition`, `setSelectedClipSpeed`, `setSelectedClipMask`, `setSelectedClipSpherical`, work-area setters que mutan modelo (`setWorkArea`, `clearWorkArea`, `markWorkIn`, `markWorkOut`, `commitWorkArea`, `createDefaultWorkArea`).

- [ ] **Step 2: Crear `TimelineWidgetEdit.cpp` con `#include "ui/TimelineWidget.h"` + includes privados necesarios; pegar cuerpos sin cambiar lógica.**

- [ ] **Step 3: Registrar en CMake**

```cmake
src/ui/TimelineWidgetEdit.cpp
```

junto a `TimelineWidget.cpp`.

- [ ] **Step 4: Build + smoke tests**

```bash
cmake --build build-debug --target video-studio
ctest --test-dir build-debug --output-on-failure
```

- [ ] **Step 5: Medir LOC**

```bash
wc -l apps/linux-studio/src/ui/TimelineWidget.cpp \
      apps/linux-studio/src/ui/TimelineWidgetEdit.cpp
```

Expected: `TimelineWidget.cpp` claramente &lt; 1600; ideal acercándose a ≤900 tras Task 5.

- [ ] **Step 6: Commit** (si autorizado)

```bash
git commit -F- <<'EOF'
refactor(ui): split TimelineWidget edit ops into separate TU

EOF
```

---

### Task 5: Extraer paint helpers de timeline (culling / filas)

**Files:**
- Create: `apps/linux-studio/src/ui/TimelinePaint.cpp` (métodos `paintEvent` helpers o `paintTracks` / `paintClips` / `paintMarkers` como `TimelineWidget::…`)
- Modify: `apps/linux-studio/src/ui/TimelineWidget.cpp`
- Modify: `apps/linux-studio/CMakeLists.txt`

**Interfaces:**
- Consumes: geometry helpers ya en widget (`timeToX`, `trackRow`, …)
- Produces: `paintEvent` delgado que llama helpers en el otro TU

- [ ] **Step 1: Identificar bloques en `paintEvent` (~línea 1209+)** — cabeceras, clips, playhead, work area, markers, empty hint.

- [ ] **Step 2: Mover a métodos privados** (declarar en `.h` si hace falta):

```cpp
void paintBackground(QPainter &p);
void paintTrackHeaders(QPainter &p);
void paintClips(QPainter &p);
void paintPlayhead(QPainter &p);
void paintWorkArea(QPainter &p);
void paintMarkers(QPainter &p);
```

Implementación en `TimelinePaint.cpp`; `paintEvent` solo orquesta.

- [ ] **Step 3: Build + `wc -l`**

Expected: `TimelineWidget.cpp` ≤ ~900 o documentar excepción residual (input events).

- [ ] **Step 4: Commit** (si autorizado)

```bash
git commit -F- <<'EOF'
refactor(ui): split TimelineWidget painting into TimelinePaint.cpp

EOF
```

---

### Task 6: Partir `MainWindow` — shell / preview / project glue

**Files:**
- Create: `apps/linux-studio/src/ui/MainWindowMenus.cpp` (o `MainWindowShell.cpp`) — `buildMenus`, `showShortcutsDialog`, `toggleFullscreen`, `togglePanel`, `applyDefaultLayout`, `restoreUiLayout`, `uiLayoutJson`, `persistSplitters`, `onLayoutChanged`, `onAbout`, `wrapRegion`, `setRailActive`, `showModule`
- Create: `apps/linux-studio/src/ui/MainWindowPreview.cpp` — `followTimelinePreview`, empty-sequence timers, `bindPreviewController`, `loadPreview`, `onPlayPause`, `onScrub`, `onPosition`, `onDuration`, `skipTimeline`, `applyLookPreview`, `applyCaptionsPreview`, `applyPreviewVolume`, clocks
- Create: `apps/linux-studio/src/ui/MainWindowProject.cpp` — `onSave`, `timelineJson`, `restoreTimeline`, `onNewProject`, `onOpenProject`, `applyOpenedProject`, `resetEditState`, `importPaths`, `addPathToTimeline`, export helpers (`runTimelineExport`, `onExport`, `onExportClip`)
- Modify: `apps/linux-studio/src/ui/MainWindow.cpp` — constructor + wiring de signals que queden
- Modify: `apps/linux-studio/CMakeLists.txt`

**Interfaces:**
- Consumes: miembros privados existentes de `MainWindow` (misma clase, multi-TU)
- Produces: `MainWindow.cpp` ≤ ~900 LOC; comportamiento idéntico

- [ ] **Step 1: Mover shell/menus primero** (menor riesgo de regress preview).

- [ ] **Step 2: Build tras cada TU nuevo.**

```bash
cmake --build build-debug --target video-studio
```

- [ ] **Step 3: Mover preview/secuencia** (usar `vs::` de `SequencePlayback` / `TimelineMath`; no reintroducir fórmulas).

- [ ] **Step 4: Mover project/import/export glue.**

- [ ] **Step 5: Medir**

```bash
wc -l apps/linux-studio/src/ui/MainWindow*.cpp
```

Expected: ningún TU &gt; ~900 sin nota en `map.md`.

- [ ] **Step 6: Smoke manual** (checklist)

- Abrir app, nuevo proyecto, import, drop a timeline  
- Play modo Secuencia (huecos)  
- Trim/split/undo  
- Export / export rango  
- Rail Automate: job card no regresa  

- [ ] **Step 7: Commit** (si autorizado)

```bash
git commit -F- <<'EOF'
refactor(ui): split MainWindow into shell/preview/project TUs

EOF
```

---

### Task 7: Checklist FFI + higiene `EngineBridge` (sin ABI nuevo)

**Files:**
- Modify: `docs/stack/linux-studio-code-practices.md` (sección FFI con ejemplo)
- Modify: `.cursor/skills/linux-studio-map/SKILL.md` (ya tiene regla ABI; reforzar)
- Modify: `apps/linux-studio/src/engine/EngineBridge.cpp` / `.h` **solo si** hay duplicación obvia de manejo de error (mensajes/`nullptr`); si no, documentar patrón actual

**Interfaces:**
- Consumes: patrón actual de `EngineBridge`
- Produces: regla escrita + (opcional) helper interno `QString lastError()` consistente

- [ ] **Step 1: Documentar en practices:**

```markdown
## FFI

Todo símbolo nuevo:

1. `include/studio_engine.h`
2. `EngineBridge` método C++
3. `extern "C"` en `crates/studio-engine/src/ffi.rs`

Prohibido: `dlsym` ad-hoc desde paneles; JSON crudo sin Bridge salvo paths ya establecidos (`timeline` JSON via session).
```

- [ ] **Step 2: Auditar paneles** — `rg "studio_engine_|EngineBridge" apps/linux-studio/src/ui` — solo Bridge.

- [ ] **Step 3: Si hay 2+ sitios con el mismo patrón de error string, extraer helper privado en Bridge (sin cambiar API pública).**

- [ ] **Step 4: Commit docs (+ bridge si hubo cambio)** (si autorizado)

---

### Task 8: Engine — frontera de errores en un crate tocado (ligero)

**Files:**
- Preferir tocar solo si un call site UI ya sufre mensajes opacos: p.ej. `export_timeline` / `enqueue_job` en `engine.rs` / `jobs.rs`
- Test: `cargo test -p studio-engine` (o el crate modificado)

**Interfaces:**
- Consumes: `Result` / strings de error existentes
- Produces: mensajes de error estables y no vacíos en la frontera FFI ya usada por export/automate

- [ ] **Step 1: Reproducir un fallo tipico** (path inexistente / timeline JSON vacío) vía Bridge o unit test Rust.

- [ ] **Step 2: Asegurar que el error llega como string no vacío al caller C++ (sin cambiar códigos de éxito).**

- [ ] **Step 3:**

```bash
cargo test -p studio-engine
cmake --build build-debug --target video-studio
```

- [ ] **Step 4: Commit** (si autorizado)

```bash
git commit -F- <<'EOF'
fix(engine): keep non-empty errors on export/job FFI boundary

EOF
```

---

### Task 9: Actualizar mapa LOC + cierre

**Files:**
- Modify: `.cursor/skills/linux-studio-map/map.md` — grafo si aparecen TUs nuevos; nota LOC
- Modify: `docs/stack/linux-studio-code-practices.md` — “Estado” con `wc -l` actual

- [ ] **Step 1: Regenerar tabla de archivos grandes**

```bash
wc -l apps/linux-studio/src/ui/*.cpp | sort -n | tail -15
```

- [ ] **Step 2: Anotar en practices la fecha y tops.**

- [ ] **Step 3: Verificar suite**

```bash
ctest --test-dir build-debug --output-on-failure
cargo test -p studio-engine
```

- [ ] **Step 4: Commit docs de cierre** (si autorizado)

---

## Orden y dependencias

```
Task1 (docs) ──► Task2 (math) ──► Task3 (types)
                      │
                      ▼
                 Task4 (edit TU) ──► Task5 (paint TU)
                      │
                      ▼
                 Task6 (MainWindow split)
                      │
                      ▼
                 Task7 (FFI docs) ──► Task8 (engine errors) ──► Task9 (cierre)
```

Tasks 4–6 son el grueso; 1–3 desbloquean calidad; 7–9 cierran el contrato.

## Self-review

1. **Spec coverage:** documento, capas, extracciones MainWindow/Timeline, FFI, engine ligero, verificación — todos tienen task.
2. **Placeholders:** sin TBD; paths y comandos concretos.
3. **Tipos:** `TimelineTypes` / `TimelineMath` / multi-TU `MainWindow*` / `TimelineWidget*` alineados entre tasks.
