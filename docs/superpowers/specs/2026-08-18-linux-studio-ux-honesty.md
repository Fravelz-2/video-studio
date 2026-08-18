# Linux Studio UX honesty — design (2026-08-18)

Delta sobre [2026-08-17-linux-studio-ux-design.md](2026-08-17-linux-studio-ux-design.md). El working tree ya cumple Fase 0 del spec anterior (rail 4, Captura sin panel duplicado, trim `sourceIn`, drop real). Esta pasada cierra **chrome que miente**.

## Goal

Una affordance = un comportamiento del engine. Preview = un archivo mpv. Export = concat FFmpeg de pista 0 + look + títulos de texto + SRT. Timeline = recorte lineal A/V vinculado. Español en chrome.

## Product truth (sin cambios)

| Lo que se ve | Lo que es |
| --- | --- |
| Preview | Un archivo en libmpv (proxy o master) |
| Export | Concat track 0, look, texto canvas, SRT opcional |
| Timeline | Recorte lineal con A/V vinculado; no compositor |

## KEEP / DROP / DEFER

- **KEEP:** rail 4 módulos, biblioteca, Automate A/C, trim/split/ripple vinculados, look (Color) en mpv y export, SRT live, captura wf-recorder, JobCard como progreso.
- **DROP (ocultar):** pistas Superposición y Música vacías; elementos canvas forma/imagen/lower-third/máscara; tab Inspector FX (no WYSIWYG); Rot sin apply; slider mezcla música huérfano; Photo/Mock en el binario; plantillas de proyecto que no cambian resolución.
- **DEFER:** compositor multi-clip, preview de secuencia, FX en mpv, tema claro, Geist, mockups 3D, keyframes, LUTs, `QTranslator`.

## Timeline

Dos filas visibles: **Vídeo** (id 0) y **Audio** (id 2). Los clips siguen usando esos ids para no romper JSON ni el mix de extras en export (tracks 2/3). Overlay/music no se pintan. Al cargar un proyecto, se fuerzan esas dos pistas.

Ripple desplaza todos los clips posteriores en las pistas del par A/V. Split re-vincula `Va↔Aa` y `Vb↔Ab`.

## Automate

- JobCard guarda `jobId`; Cancelar / Reintentar / Abrir usan esa id.
- Cola = historial (preset + estado), sin `%` duplicado.
- Revisión visible solo si el job activo está `awaiting_review`.
- Checkbox cama solo en `talking-head-short`. Desmarcado omite el step `bed-music` (`enqueue_job(..., skip_bed)`).
- `pollProxies` no recarga preview si `previewLocked`, `exportBusy` o hay `awaiting_review`.
- Tras captura: import + `selectAsset` + Automate. Salir del rail Captura restaura pestaña Proyecto.

## Inspector / canvas

- Tabs: Texto, Transformar (X Y W H, sin Rot), Color, Clip.
- `setTarget` rellena texto y rect. Canvas solo pinta `text`/`title`. Sin elementos: overlay transparente al ratón. Sin handles de resize.

## Atajos / preview

- `ShortcutOverride` en campos de texto **consume** el evento (`return true`).
- Drop con duración placeholder 10 s se corrige cuando llega `durationChanged` del mismo path.
- `sub-remove` antes de `sub-add`; SRT vacío quita subs.
- Post-export: Sí/No en español; default No; Sí llama `lockPreview`.

## Copy ES

Línea de tiempo, Sin tareas, N previews, Exportación lista/falló, Vídeo en drop zone, Superposiciones (categoría disco, no pista), Cargar SRT del job.

## Verificación

Build debug, `cargo test -p studio-engine`, doctor. Manual: cama off no mezcla; Talking Head sin Revisión; SRT no dispara Space; ripple mueve el par siguiente; export default no cambia el archivo.
