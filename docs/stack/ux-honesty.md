# Linux Studio UX honesty

Contrato de producto del chrome Qt: una affordance = un comportamiento del engine. Identidad y loop (grabar/importar → Automatizar → pulir en Secuencia → exportar): [product-identity.md](product-identity.md). Tokens y layout en código: `apps/linux-studio/src/ui/Theme.h` + `resources/theme.qss`. Build / SLA / preview backend: [linux-native.md](linux-native.md).

## Goal

**Add until true:** no ocultar controles para “parecer” honestos; implementar el comportamiento hasta que lo visible sea real y bueno. Copy de progreso solo como estado intermedio.

Una affordance = un comportamiento del engine. Export = concat FFmpeg de pista 0 + look + títulos + SRT + transiciones entre clips cuando el clip las declara. Timeline = recorte lineal; A/V vinculado solo si el medio tiene las dos pistas. Español en chrome.

## Product truth

| Lo que se ve | Lo que es |
| --- | --- |
| Preview (biblioteca) | Un archivo en libmpv (proxy o master) |
| Preview (línea de tiempo) | Capa base = libmpv (identidad o escala/posición vía vf). El compositor pinta xfade y PiP; audio en libmpv (hasta 3 +A). Huecos = fondo de composición |
| Still Studio (Foto) | Ventana satélite: fotograma vía `extract_frame`, bake Qt (crop/look/capas) → Medios o Descargar |
| Export | Cola serial (un FFmpeg): secuencia MP4 (pista 0 + huecos + look + canvas + +V/+A), clips sueltos, solo audio, miniatura del clip bajo el cabezal. % real de FFmpeg. SRT sidecar opcional.
| Timeline | Recorte lineal con A/V vinculado **solo si el medio tiene las dos pistas**; V1 abajo y números hacia arriba; +V PiP (transform) y +A mix; keyframes en diamantes bajo el clip seleccionado |

## KEEP / roadmap / DEFER

- **KEEP:** rail 6 módulos (Medios / Fondo / Textos / Efectos / Grabar / Auto), biblioteca con carpetas virtuales por proyecto (acordeón anidable; no mueven archivos), Automate A/C, trim/split/ripple/lift vinculados, look (Color) en mpv, compositor de Secuencia y export (presets + temperatura/tinte), SRT live (botón «Aplicar SRT del job»), captura con micrófono (wf-recorder `-a` / ffmpeg pulse; PortalGst no graba sonido; cámara en overlay solo con ffmpeg), JobCard como progreso, mute/lock de cabecera, marcadores, menú contextual de clip, multi-select + copiar/pegar/duplicar, badge de transición (F/→/B/W) en borde derecho del clip saliente, velocidad y volumen/fades por clip (Inspector + preview envelope + export, incluidas extras +A/+V en export), extras +A en preview (hasta 3 que solapan, `amix` lavfi; no el mismo path que el vídeo) y slider de volumen de música (`mix.music`), presets de título (simple/negrita/sombra/caja), color de relleno de título, canvas con arrastre **y handles de resize** de títulos y del clip de vídeo seleccionado + undo/redo, animaciones de título (export + opacidad en canvas durante play), DnD de asset/título al preview, máscara rect/elipse por clip (`geq` en preview + export), vista 360 equirect (pan/FOV en preview + `v360` reframe en export), fondo de composición (`composition.background`: color / degradado / imagen / vídeo) en huecos vacíos (preview + export), espacios vacíos **sin** hatch ni overlay «Hueco», un reloj de transport = tiempo de timeline **con** huecos (`concatTimeAt` / `concatDuration` ≈ span), Still Studio (Foto) en **ventana satélite** (tecla 7 / Ver → Editor de fotos; no es un rail): capturar fotograma, crop/look/texto/formas/máscara, Agregar a Medios o Descargar (sesión efímera), autosave 30 s + recuperación, panel de export modeless con cola serial, % FFmpeg, clips individuales, sidecar SRT, calidad, solo audio y miniatura del clip bajo el cabezal.
- **KEEP (CapCut-class):** pila de filtros por clip (módulo Efectos), transiciones xfade con duración, compositor de secuencia, keyframes (opacidad/posición/escala/rotación), LUT `.cube`, chromakey, pegatinas `canvas.kind=image`, Rot/transform de clip con apply en export.
- **No reintroducir:** pistas Superposición/Música vacías; tab Inspector FX genérico (la pila vive en Efectos); Photo/Mock falso; plantillas de proyecto falsas.
- **DEFER de producto:** máscaras polígono libres, export esférico 360 completo (solo reframe plano), tema claro, Geist, mockups 3D, `QTranslator`, beauty face ML, plantillas cloud CapCut.

## Tokens / chrome

Fuente: `Theme.h` (`railWidth` 72, `timelineDefault` 300, zinc `#000000` / `#141418` / `#1c1c22`). Clips vídeo `#3d4a7a` borde `#8b9cff`; audio `#0f3d32` / `#2dd4a0`. Acento púrpura. QSS con placeholders `{{accent}}` etc. (`Theme::applyTokens`). Fuente Inter embebida. Títulos de panel: `PanelTitle`. Cajas `StudioRegion` y `StudioRail` con borde 1 px, `regionRadius` 8 y gutter `regionGap` 8.

## Source-follow (preview)

libmpv carga **un** archivo: el clip bajo el cabezal (pista 0 o audio / pista extra seleccionada).

- Tiempo de fuente = `sourceIn + (playhead − start)`. Un reloj `m:ss / m:ss`: en la línea de tiempo es `concatTimeAt` / `concatDuration` (span, con huecos); al previsualizar un medio de la biblioteca es la posición del archivo. Switcher **Secuencia / Medio** en la barra (también Ver → Vista previa). Clic en biblioteca = Medio aunque haya un clip seleccionado; clic en la línea de tiempo o en un clip = Secuencia. Sin medio seleccionado, Medio se deshabilita.
- Espacio vacío (sin hatch ni etiqueta): al pulsar Play se **reproduce el fondo** de composición hasta el siguiente clip. El span acaba en el último clip, marcador o rango I/O (sin cola vacía de 2 s / minSpan). La secuencia **no** pausa en un hueco interno si el span continúa.
- IDs de clip: UUID al añadir y al partir (mismo archivo dos veces = dos ids).
- `pollProxies` no pisa el preview si hay clips en la línea de tiempo o `m_followingTimeline`.
- J/K/L: −1 s / pausa / play (no shuttle). En Secuencia, skip y scrub siguen el span; en Medio buscan en el archivo.
- Look + `v360` se aplican vía `vf` de libmpv (`setVideoFilter`). En Secuencia, sin xfade, esa imagen es la capa base (el compositor no la tapa).

## Timeline

- Una pista = un carril. Dos clips de la misma pista no pueden solaparse en tiempo. Si las pistas no caben, barra vertical (rueda = tiempo; Mayús o columna de nombres = pistas). Vídeo: V1 abajo (id 0, concat/export); +V apila encima. Audio: A1 arriba del bloque de audio.
- Soltar un vídeo con audio crea el par vinculado en la pista de audio libre (A1 si cabe). Un audio (mp3/wav/…) solo entra en +A; un vídeo sin pista de audio no inventa un clip de audio. El pane/scroll deja ver vídeo y audio.
- Soltar o mover encima de un ocupante crea una pista nueva del mismo tipo (tope 6). El ghost pinta el destino de `resolveLane` (pista nueva, imán o rechazo) **antes** de soltar. Si no cabe, el clip se magnetiza al hueco válido más cercano. El ocupante no se mueve. Soltar sobre una pista bloqueada muestra «Pista bloqueada» y no hace nada.
- Arrastrar un clip deja el original en su sitio; el ghost es el único que sigue al puntero. Asas de trim (`trimHandlePx`) ganan al cabezal si coinciden; el cabezal se puede agarrar encima del cuerpo del clip.
- Trim se para en el vecino; no crea pistas.
- Vídeo extra en export = overlay PiP (`transform` x/y/w/h/rot/opacidad). Audio extra = mix. Preview de secuencia pinta el PiP en el compositor.
- Clips de vídeo: filmstrip de fotogramas a ratio nativo (ffmpeg async; Ayuda → Ajustes: ilustrar cada tramo o repetir la captura inicial). Audio: waveform de picos. Placeholder de catálogo hasta que llega la cache.
- Drop de asset también aceptado en el **preview** (inserta en playhead, pista 0).

Cabecera: mute y lock. Lock bloquea trim/move/razor/ripple/drop en esa pista (y el par vinculado). Mute en Audio omite extras en export y silencia preview. Mute en Vídeo (id 0) silencia el audio muxed (`-af volume=0` en concat); el vídeo se exporta igual.

Marcadores: `M` añade; persistidos en JSON `markers`; clic en la bandera busca; clic derecho renombra/borra; Ir a… / Mayús+M / Ctrl+M.

Ripple desplaza todos los clips posteriores en las pistas del par A/V. Lift (Mayús+Supr) quita el clip y deja el hueco. Split re-vincula `Va↔Aa` y `Vb↔Ab`. Drop en X = `start` en ese tiempo. Desvincular (Inspector Clip o menú) deja de mover el par.

## Efectos

- Rail Efectos: catálogo xfade (fundido, slides, wipes, círculo, pixelize, zoom) con duración 0,15–2 s; pila de filtros (blur, viñeta, grano, B/N, contraste, brillo, LUT, chromakey). Badge + cuña proporcional a la duración. Modo Secuencia: compositor mezcla los dos clips. Modo Medio: vf de mpv (filtros + fundido).
- Animaciones de título (entrada/salida en fundido) en export y opacidad del canvas en preview.
- Velocidad y volumen/fades por clip en Inspector Clip; preview envelope + export `volume`/`afade`. Hasta 3 extras +A que solapan se mezclan en mpv (`lavfi-complex` + `amix`). Volumen de música (`mix.music`) escala esas pistas en preview y export. Extra +V = PiP (transform, filtros, máscara, 360, fades) en compositor de secuencia y en export.
- Máscara por clip (rect/elipse, feather, invert): `geq` en Medio y export; en Secuencia el compositor recorta teselas (look + blur/B/N/viñeta/grano). LUT `.cube` / chromakey / 360 no se fingen en tesela (Medio + export).
- 360: flag «Es 360» + yaw/pitch/fov; pan en preview; export `spherical_v360_vf` → plano.

## Automate

- JobCard guarda `jobId`; Cancelar / Reintentar / Abrir / Exportar corte usan esa id. Sin job: título «Sin tarea activa» y botones deshabilitados.
- Historial (etiqueta ES del preajuste + estado), sin `%` duplicado ni ids crudos (`talking-head-short`). Pasos en español (`probe` → Analizar).
- «Abrir en editor»: añade el MP4 al timeline, hidrata SRT en Textos **sin** cambiar de rail, activa modo **Secuencia** (no `lockPreview` / Medio). Aviso en la barra de estado. «Exportar corte» abre el diálogo de export (Ctrl+E).
- Revisión visible solo si el **job activo** está `awaiting_review`.
- Checkbox cama solo en `talking-head-short`. Desmarcado omite el step `bed-music` (`enqueue_job(..., skip_bed)`).
- `pollProxies` no recarga preview si `previewLocked`, `exportBusy`, hay clips en timeline o hay `awaiting_review`.
- Tras captura: import + `selectAsset` + **abrir Automate**. El MP4 incluye micrófono si el backend lo admite (checkbox «Grabar micrófono»). Cámara = vista previa; overlay en el archivo solo con ffmpeg + v4l2. Salir del rail Captura restaura pestaña Proyecto.
- SRT: `jobCaptions(jobId, preset)`; no caer al SRT lexicográfico de `exports/` si el job no tiene.

## Inspector / canvas

- Tabs visibles solo con selección: Texto, Transformar, Color, Clip (velocidad, volumen, fades, vincular). Máscara y 360 en el grupo **Más**. Vacío: «Selecciona un clip».
- `setTarget` rellena texto, fill y rect. Canvas pinta `text`/`title` con estilos, handles de resize y opacidad de animación de título. Clip de vídeo seleccionado: recuadro + asas (escala uniforme, arrastre = posición). Sin elementos / máscara / 360 / clip: overlay transparente al ratón.
- Arrastrar título desde Textos (`application/x-studio-text-preset`) crea elemento bajo el cursor en el preview **o** un título centrado si se suelta en la línea de tiempo.

## Atajos / preview

- `ShortcutOverride` en campos de texto **consume** el evento (`return true`).
- Drop con duración placeholder 10 s se corrige cuando llega `durationChanged` del mismo path.
- `sub-remove` antes de `sub-add`; SRT vacío quita subs.
- Post-export: Sí/No en español; default No; Sí llama `lockPreview`.
- Archivo: Nuevo/Abrir proyecto vs Importar (Ctrl+O). 1–5 = módulos del rail.
- `?` / Ctrl+/ diálogo de atajos en dos columnas (incluye mute/lock y marcadores).
- Salir: Guardar / Descartar / Cancelar. Export: Cancelar no cierra el diálogo (aborta FFmpeg). Quemar SRT desmarcado por defecto.

## Copy ES

Línea de tiempo, Sin tareas, N vistas previas, Exportación lista/falló, Vídeo o audio en drop zone, Superposiciones (categoría disco, no pista), Aplicar SRT del job, Doctor «correcto»/«falta», Pista bloqueada, Audio vinculado.

**Sin `tr()`.** La chrome es español fijo (`QStringLiteral`), decisión de producto: `QTranslator` está en DEFER arriba. No envolver strings en `tr()` ni introducir `.ts` / `.qm`; el coste del refactor no compra nada mientras no haya un segundo idioma comprometido.

Términos acordados (no mezclar con el inglés): **preajuste** (no «preset»), **vídeo hablado** (no «talking head»), **momentos destacados** (no «highlights»), **detectar automáticamente** (no «auto» en el selector de idioma), **neutro / intenso / cálido / frío** para los ajustes de color, **Posición X/Y**, **Ancho**, **Alto** en el inspector. Los ids de código siguen en inglés (`talking-head-short`, `vivid`), solo cambia lo que se lee en pantalla.

## Tono semántico

Errores y avisos que bloquean una acción van en rojo vía `vs::theme::setTone(w, "danger")`, no como `MutedLabel`. `setTone` mueve la propiedad `tone` y repolisa; hay reglas `QLabel[tone="danger"|"ok"|"accent"]` en `theme.qss`. Prohibido `setStyleSheet("color:…")` inline: gana al tema y deja el widget fuera de la paleta.

## Verificación

Build debug, `cargo test -p studio-engine`, doctor. Manual: cama off no mezcla; Talking Head sin Revisión; SRT no dispara Space; ripple mueve el par siguiente; Mayús+Supr deja hueco; export default no cambia el archivo; espacios vacíos sin hatch; Play salta al siguiente clip; mute audio omite extras; mute vídeo silencia muxed; lock no recorta; marcador sobrevive guardar/abrir; Desvincular deja de ripple-mover el par; Corte sin huecos; captura con mic produce audio en el MP4; job kill+reabrir → Reintentar; export con clip borrado falla; Secuencia muestra look/máscara; dos +A se oyen; Fundido en export con xfade; fade in/out se oye en preview; extra +A se oye sobre el clip; resize de título en canvas = export; máscara elipse en export; 360 reframe en export; Abrir en editor deja Secuencia (pista 0) sin saltar a Textos; Exportar corte abre el diálogo.
