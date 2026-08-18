# Linux Studio UX — design (2026-08-17)

## Goal

Alinear la UI Qt con el producto real: **Automate + recorte lineal + export concat**. Una affordance = un comportamiento. Español en chrome. Preview honesto (un archivo mpv, no secuencia).

## Product truth

| Lo que se ve | Lo que es |
| --- | --- |
| Preview | Un archivo en libmpv (proxy o master) |
| Export | Concat FFmpeg de track 0, look, texto canvas, SRT opcional |
| Timeline | Recorte lineal con A/V vinculado; no compositor |

## KEEP / DROP / DEFER

- **KEEP:** rail 4 módulos, biblioteca, Automate A/C, trim/split/ripple, look, captions mpv, captura wf-recorder.
- **DROP (ocultar):** Foto, Mock, Multi, FX que no exportan (fundido, máscaras), Fondos sin slot, Ganancia huérfana, CapturePanel duplicado en el stack derecho.
- **DEFER:** compositor multi-clip, preview de secuencia, tema claro, Geist, prompt-to-video, mockups 3D, keyframes, LUTs, `QTranslator`.

## Rail (índices)

| Índice | Label | Tooltip | Acción |
| --- | --- | --- | --- |
| 0 | Auto | Automatizar | Stack → AutomatePanel |
| 1 | Editar | Inspector | Stack → InspectorPanel |
| 2 | Subs | Subtítulos y elementos | Stack → StudioSidePanels |
| 3 | Captura | Grabar pantalla | Pestaña Grabar de la biblioteca (no cambia stack) |

Menú Ver lista los cuatro. Captura no instancia un segundo `CapturePanel` a la derecha.

## Copy ES (chrome)

Iman, Subtítulos, Codificador, Superposición, Recurso, Tarea, Música de fondo. Nombres de producto (Talking Head) pueden quedar. J/K/L se documentan como −1 s / pausa / play, no shuttle.

## Fase 0 — Honestidad

- Hit-test de bordes asigna clip; trim vinculado actualiza `sourceIn`.
- Empty hint de timeline visible (pintar después de pistas o no pintar pistas vacías).
- Un `PanelHeader` en Inspector.
- Splitters 6 px; focus en `QToolButton`.
- First-run «Más tarde» no marca onboarding permanente. Doctor con Instalar / Abrir carpeta.

## Fase 1 — Automate ≤3 clics

Drop → `importPaths`. Auto-seleccionar asset (`original_name`). JobCard única. `pollProxies` no pisa preview de review/export. Review C solo `awaiting_review`. Handoff a Subs, sin abrir ZIP. Banner Whisper. Checkbox cama `bed.mp3`. Idioma auto/es/en.

## Fase 2 — Editor lineal

Drag biblioteca → timeline (`application/x-studio-asset`). Sin insert silencioso `onDuration`. `QAction` atajos que no roban campos de texto. V/B sincronizan toolbar. Transporte: «Viendo [archivo], no la secuencia». Export no sustituye preview. SRT live. Captura «Grabando…». Canvas: resize o no pintar handles.

## Verificación

Fase 0: 4 ítems en riel; trim cambia duración+sourceIn; hint vacío visible.
Fase 1: drop mp4 → Procesar; fallos en JobCard; review no se revierte a 1,2 s.
Fase 2: drag crea V+A; escribir SRT no dispara Space/S; A/V trim sync.
