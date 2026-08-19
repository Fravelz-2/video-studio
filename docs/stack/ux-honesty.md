# Linux Studio UX honesty

Contrato de producto del chrome Qt: una affordance = un comportamiento del engine. Tokens y layout en código: `apps/linux-studio/src/ui/Theme.h` + `resources/theme.qss`. Build / SLA / preview backend: [linux-native.md](linux-native.md).

## Goal

Una affordance = un comportamiento del engine. Preview = un archivo mpv. Export = concat FFmpeg de pista 0 + look + títulos de texto + SRT. Timeline = recorte lineal A/V vinculado. Español en chrome.

## Product truth (sin cambios)

| Lo que se ve | Lo que es |
| --- | --- |
| Preview | Un archivo en libmpv (proxy o master): el clip bajo el cabezal |
| Export | Concat track 0, look, texto canvas, SRT opcional. Huecos no se exportan |
| Timeline | Recorte lineal con A/V vinculado; no compositor |

## KEEP / DROP / DEFER

- **KEEP:** rail 4 módulos, biblioteca, Automate A/C, trim/split/ripple vinculados, look (Color) en mpv y export, SRT live, captura wf-recorder, JobCard como progreso, mute/lock de cabecera, marcadores, menú contextual de clip.
- **DROP (ocultar):** pistas Superposición y Música vacías; elementos canvas forma/imagen/lower-third/máscara; tab Inspector FX (no WYSIWYG); Rot sin apply; slider mezcla música huérfano; Photo/Mock en el binario; plantillas de proyecto que no cambian resolución.
- **DEFER:** compositor multi-clip, preview de secuencia, FX en mpv, tema claro, Geist, mockups 3D, keyframes, LUTs, `QTranslator`.

## Tokens / chrome

Fuente: `Theme.h` (`railWidth` 72, `timelineDefault` 240, zinc `#000000` / `#141418` / `#1c1c22`). Clips vídeo `#3d4a7a` borde `#8b9cff`; audio `#0f3d32` / `#2dd4a0`. Acento púrpura. QSS con placeholders `{{accent}}` etc. (`Theme::applyTokens`). Fuente Inter embebida. Títulos de panel: `PanelTitle`. Cajas `StudioRegion` y `StudioRail` con borde 1 px, `regionRadius` 12 y gutter `regionGap` 12.

## Source-follow (preview)

La vista previa **no** es la secuencia concatenada. libmpv carga **un** archivo: el clip de pista 0 (o audio si no hay vídeo) bajo el cabezal.

- Tiempo de fuente = `sourceIn + (playhead − start)`. Reloj **Fuente** = posición en el archivo; reloj **Corte** = tiempo concatenado de pista 0 (sin huecos).
- Hueco (hatch + overlay «Hueco — no se exporta»): pause; al pulsar Play se salta al siguiente clip. En reproducción se saltan huecos.
- IDs de clip: UUID al añadir y al partir (mismo archivo dos veces = dos ids).
- `pollProxies` no pisa el preview si hay clips en la línea de tiempo o `m_followingTimeline`.
- J/K/L: −1 s en el corte / pausa / play (no shuttle). Scrub del transport = archivo fuente.

## Timeline

- Una pista = un carril. Dos clips de la misma pista no pueden solaparse en tiempo.
- Soltar o mover encima de un ocupante crea una pista nueva del mismo tipo (tope 6). Si no cabe, el clip se magnetiza al hueco válido más cercano. El ocupante no se mueve.
- Trim se para en el vecino; no crea pistas.
- Vídeo extra en export = overlay sobre concat de pista 0. Audio extra = mix. La vista previa sigue siendo **un** archivo mpv (clip bajo el cabezal), no la pila.
- Clips de vídeo: filmstrip de fotogramas (ffmpeg async). Audio: waveform de picos. Placeholder de catálogo hasta que llega la cache.

Cabecera: mute y lock. Lock bloquea trim/move/razor/ripple/drop en esa pista (y el par vinculado). Mute en Audio (id 2) omite extras en export y silencia preview. Mute en Vídeo (id 0) silencia el audio muxed (`-af volume=0` en concat); el vídeo se exporta igual.

Marcadores: `M` añade; persistidos en JSON `markers`; clic en la bandera busca; clic derecho renombra/borra; Ir a… / Mayús+M / Ctrl+M.

Ripple desplaza todos los clips posteriores en las pistas del par A/V. Split re-vincula `Va↔Aa` y `Vb↔Ab`. Drop en X = `start` en ese tiempo. Mix `music` por defecto 0. Desvincular (Inspector Clip o menú) deja de mover el par.

## Automate

- JobCard guarda `jobId`; Cancelar / Reintentar / Abrir usan esa id. Sin job: botones deshabilitados.
- Historial (preset + estado), sin `%` duplicado. Pasos en español (`probe` → Analizar).
- Revisión visible solo si el **job activo** está `awaiting_review`.
- Checkbox cama solo en `talking-head-short`. Desmarcado omite el step `bed-music` (`enqueue_job(..., skip_bed)`).
- `pollProxies` no recarga preview si `previewLocked`, `exportBusy`, hay clips en timeline o hay `awaiting_review`.
- Tras captura: import + `selectAsset` + Automate. Salir del rail Captura restaura pestaña Proyecto.
- SRT: `jobCaptions(jobId, preset)`; no caer al SRT lexicográfico de `exports/` si el job no tiene.

## Inspector / canvas

- Tabs: Texto, Transformar (X Y W H, sin Rot), Color, Clip (in/out + A/V vinculado + Desvincular).
- `setTarget` rellena texto y rect. Canvas solo pinta `text`/`title`. Sin elementos: overlay transparente al ratón. Sin handles de resize.

## Atajos / preview

- `ShortcutOverride` en campos de texto **consume** el evento (`return true`).
- Drop con duración placeholder 10 s se corrige cuando llega `durationChanged` del mismo path.
- `sub-remove` antes de `sub-add`; SRT vacío quita subs.
- Post-export: Sí/No en español; default No; Sí llama `lockPreview`.
- Archivo: Nuevo/Abrir proyecto vs Importar (Ctrl+O). 1–4 = Auto / Editar / Subs / Captura.
- `?` / Ctrl+/ diálogo de atajos en dos columnas (incluye mute/lock y marcadores).
- Salir: Guardar / Descartar / Cancelar. Export: Cancelar no cierra el diálogo (aborta FFmpeg). Quemar SRT desmarcado por defecto.

## Copy ES

Línea de tiempo, Sin tareas, N vistas previas, Exportación lista/falló, Vídeo o audio en drop zone, Superposiciones (categoría disco, no pista), Cargar SRT del job, Doctor «correcto»/«falta», Pista bloqueada, A/V vinculado.

## Verificación

Build debug, `cargo test -p studio-engine`, doctor. Manual: cama off no mezcla; Talking Head sin Revisión; SRT no dispara Space; ripple mueve el par siguiente; export default no cambia el archivo; cabezal en hueco muestra overlay; Play salta al siguiente clip; mute audio omite extras; mute vídeo silencia muxed; lock no recorta; marcador sobrevive guardar/abrir; Desvincular deja de ripple-mover el par.
