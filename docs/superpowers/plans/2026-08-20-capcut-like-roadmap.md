# CapCut-like + honesty — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cerrar gaps de lo que ya existe (preview ≈ export, affordances visibles) y luego añadir un paquete CapCut-lite acotado, sin romper el contrato de `ux-honesty.md`.

**Architecture:** Qt UI (timeline / motion / preview) expresa estado real; export FFmpeg en `studio-engine` (`composite.rs`, `engine.rs`) es la fuente de verdad. Preview sigue siendo libmpv (un archivo); no compositor multi-clip WYSIWYG (DEFER). CapCut-lite = affordances + velocidad por clip + más transiciones/texto, no clones de plantillas cloud.

**Tech Stack:** Qt 6 C++, libmpv, Rust `studio-engine` + FFmpeg filters (`xfade`, `setpts`/`atempo`, `drawtext`).

## Global Constraints

- Rama activa: `feat/linux-native-studio`; no tocar stack web.
- Español en chrome; una affordance = un comportamiento real del engine.
- No reintroducir: keyframes genéricos, LUTs, compositor multi-clip WYSIWYG, canvas forma/imagen/máscara, pistas Superposición/Música vacías.
- DEFER explícito permanece en `docs/stack/ux-honesty.md` salvo decisión de producto.
- SLA: paint timeline ≤16 ms; scrub proxy ≥30 fps.

## Inferencia de producto

| Prioridad | Frente | Por qué |
| --- | --- | --- |
| P0 | Honesty de lo existente | Transiciones/animaciones ya exportan; falta señal en UI y preview de secuencia robusto |
| P1 | CapCut-lite edición | Velocidad por clip, badges/cut icons, más xfade, estilos de texto |
| P2 | CapCut-lite Automate | Presets más “one-tap”, captions UX, bed/music polish |
| P3 | Diferenciadores | n8n/daemon, captura → Auto (ya KEEP); no competir con CapCut cloud |

## File map

| Área | Archivos |
| --- | --- |
| Timeline badges / cut UI | `TimelineWidget.cpp/.h`, `Theme.h` |
| Efectos UI | `MotionPanel.cpp/.h`, `MainWindow.cpp` |
| Preview secuencia | `PreviewController.*`, `SequencePlayback.h`, `MainWindow.cpp`, `tests/sequence_playback_test.cpp` |
| Export transiciones / texto | `crates/studio-engine/src/composite.rs`, `engine.rs` |
| Velocidad por clip | `TimelineClip` + `ProjectSession` + `engine.rs` export + Inspector |
| Contrato producto | `docs/stack/ux-honesty.md`, `docs/stack/linux-native.md` |

---

## Fase P0 — Honesty (cerrar lo que ya hay)

### Task 1: Badges de transición en timeline (CapCut cut icon)

**Goal:** Que Fundido/Deslizamiento se vean en el clip saliente sin abrir Efectos.

**Files:**
- Modify: `apps/linux-studio/src/ui/TimelineWidget.cpp`
- Modify: `docs/stack/ux-honesty.md` (KEEP: badge en borde derecho)

- [ ] **Step 1:** En `paintEvent`, tras el badge A/V, si `effects` contiene `fade` o `slide`, pintar cuña + etiqueta corta (`F` / `→`) en el borde derecho del clip (solo pistas vídeo, `w >= 36`).
- [ ] **Step 2:** Build debug / smoke visual: clip con Fundido muestra badge; Corte seco no.
- [ ] **Step 3:** Commit solo si el usuario lo pide.

### Task 2: Robustez preview secuencia (ya parcialmente hecho)

**Goal:** Play en modo Secuencia no se corta por pauses mpv / huecos.

**Files:** `SequencePlayback.h`, `PreviewController.cpp`, `MainWindow.cpp`, `tests/sequence_playback_test.cpp`

- [ ] **Step 1:** Verificar tests `sequence_playback_test` en CMake y CI.
- [ ] **Step 2:** Manual: 3 clips + hueco + Play secuencia → salta huecos y sigue.
- [ ] **Step 3:** Documentar límite honesty: aún no hay xfade en preview.

### Task 3: Copy Effects honest

**Goal:** Hint de MotionPanel alineado con badges (export sí; preview no).

- [ ] Actualizar hint: mencionar badge en timeline + “preview de transición: pendiente”.

### Task 4: Checklist export = UI

- [ ] Smoke: fade/slide → `xfade` en stderr/filter; anim-in/out → alpha en `drawtext`.
- [ ] Si falla, arreglar `composite.rs` / `engine.rs` (no quitar UI).

---

## Fase P1 — CapCut-lite edición

### Task 5: Velocidad por clip (0.5× / 1× / 1.5× / 2×)

**Goal:** Como CapCut speed on clip; preview transport speed sigue siendo solo preview.

**Files:** `TimelineClip` (+ `speed`), `ProjectSession`, `InspectorPanel` o `MotionPanel`, `engine.rs` (`setpts`/`atempo`), tests Rust.

- [ ] Schema JSON `speed` default 1.0
- [ ] Export aplica speed; duración timeline = sourceDur / speed
- [ ] UI combo en Inspector Clip
- [ ] Tests unitarios filter chain

### Task 6: Más transiciones xfade (whitelist corta)

**Goal:** 2–3 variantes CapCut-like sin menú infinito.

- [ ] Añadir p.ej. `fadeblack`, `wipeleft` (o `circlecrop`) mapeadas en `clip_transition` + botones MotionPanel.
- [ ] Badges timeline reutilizan Task 1.

### Task 7: Estilos de título (2–3 presets)

**Goal:** CapCut text presets mínimos: peso/sombra/caja.

- [ ] Presets en módulo Textos; export vía `canvas_text_vf_ex`.
- [ ] Sin lower-thirds / formas (DEFER).

---

## Fase P2 — CapCut-lite Automate + captions

### Task 8: Captions UX

- [ ] Aplicar SRT del job a timeline/canvas con un clic más claro.
- [ ] Estilo quemado alineado con presets de texto (Task 7).

### Task 9: Performance P1 (de `linux-native.md`)

- [ ] Proxy poll sin rebuild completo de biblioteca.
- [ ] `ResourcesTab` scan async.
- [ ] Índices SQLite jobs.

---

## Fase P3 — Explícitamente fuera (no implementar)

- Keyframes, LUTs, compositor multi-clip WYSIWYG, plantillas cloud CapCut, beauty face, tema claro, Geist.

---

## Orden de ejecución recomendado

1 → 3 → 2 → 4 → 5 → 6 → 7 → 8 → 9

**Done cuando (P0):** badges visibles, secuencia estable, copy honest, export verificado.  
**Done cuando (P1):** speed por clip + ≥1 transición nueva + ≥1 preset texto.
