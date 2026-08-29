# Linux Studio — Changelog

## Unreleased

### Added
- Medios: carpetas virtuales en Proyecto (crear, anidar, renombrar, borrar; arrastrar o «Mover a…»)
- Preview: arrastrar las asas del clip seleccionado en el reproductor escala y mueve el medio (misma transform que el inspector)
- Ayuda → Ajustes: ilustrar cada tramo o repetir la captura inicial del filmstrip
- Jobs: al arrancar, las tareas `running` huérfanas pasan a fallidas («La tarea se interrumpió») y se pueden reintentar; cancelar mata solo el grupo de ese job y borra su `tmp/`
- Captura: checkbox «Grabar micrófono» (wf-recorder `-a`, ffmpeg pulse); aviso si el modo no graba sonido; cámara = vista previa salvo overlay v4l2 con ffmpeg
- Secuencia: look, filtros baratos y máscara rect/elipse en el compositor (tope 6 capas); LUT/chromakey/360 siguen en Medio y export
- Preview: mezcla de hasta 3 pistas +A que solapan (`amix`); slider «Volumen de música» (`mix.music`) en Textos/Audio
- Export: PiP +V con filtros/máscara/360/fades; `rangeIn`/`rangeOut` recorta overlays y +A; concat `-c copy` si el corte es plano
- Undo de composición (look, fondo, mix, animación de títulos) si no hay undo de timeline/canvas
- Inspector: `AccessibleName` en Color, Clip, máscara; descripción de mute/lock en la línea de tiempo
- Masters grandes (~10 GB): el clip pasa al proxy 540p al terminar; mpv restaura demuxer 64 MiB tras captura y escala el master a 540 mientras no hay proxy; Secuencia deja ver mpv en la capa base (compositor = xfade/PiP)

### Fixed
- Preview: el switcher Secuencia/Medio vuelve a la barra; clic en biblioteca entra en Medio aunque haya un clip seleccionado; skip ±5 s en Medio busca en el archivo
- Timeline: un mp3 (o vídeo sin audio) ya no crea el par A/V fantasma; el proxy `.mp4` no manda sobre el master
- Timeline: la onda se decodifica a 8 kHz y se pinta como envolvente, no puntitos de un resample a 200 Hz
- Preview: al escalar el clip en Secuencia se mantiene libmpv (misma calidad que Medio); el compositor ya no estira teselas de filmstrip
- Medios: la zona compacta «Importar» ya no recorta el texto (altura mínima 72 px y padding inferior)
- Timeline: la regla muestra minutos:segundos (`2:00`), no segundos crudos (`120s`)
- Timeline: teselas del filmstrip a ratio nativo (no se estiran al hacer zoom ni en clips largos/cortos)
- Medios: tamaños ≥ 1024 MB se muestran en GB/TB para que la tarjeta no recorte «1341.9…»
- Timeline: scroll vertical de pistas cuando no caben; rueda sigue siendo tiempo (Mayús o cabecera = pistas)
- Timeline: filmstrip y onda del tramo visible (un vídeo largo ya no estira un fotograma); seeks si cada tesela cubre > 2 s
- Miniatura de catálogo: timeout 20 s y reintento en t=0 si el seek a 0,5 s falla
- Timeline: pistas de vídeo numeradas hacia arriba (V1 = programa abajo; +V encima)
- Timeline: soltar un vídeo (también en +V) crea el par de audio y lo deja a la vista
- Export: clip con path vacío o archivo ausente aborta con lista, no se salta en silencio
- Automate: timeout de silence-detect proporcional a la duración (suelo 120 s, tope 30 min); Whisper con tope 30 min
- Concat con filter graph usa la misma lista de encoders HW que un segmento
- Retry de job: los pasos `done` se conservan; solo se reencolan el fallido y los posteriores
- Proxy: tras 3 fallos no se reencola en caliente (pausa 45 s)
- Import: confirmación si un archivo a copiar pesa ≥ 200 MiB
- Timeline: la onda usa el proxy de studio (`/proxies/`) en vez de decodificar el master de varios GB

### Changed
- Preview: un reloj `m:ss / m:ss`; switcher Secuencia/Medio en la barra (clic en biblioteca o en la línea de tiempo; Ver → Vista previa sigue disponible)
- Inspector: vacío sin pestañas; máscara y 360 en «Más»; copy sin jerga de engine
- Timeline: barra compacta (partir / imán / zoom); duración mínima en Ayuda → Ajustes
- Timeline: mover y soltar pintan un ghost del destino (`resolveLane`); B y las tijeras parten en el cabezal; títulos se sueltan también en la línea de tiempo
- Grabar: cámara, micrófono y cuenta atrás en «Opciones»
- Chrome: `regionGap` 8 y `regionRadius` 8
- Keyframes de transform: paso de bake 0,1 s (tope 200 piezas)
- Silence-cut: segmentos en paralelo (2 con encoder HW, 4 con libx264); un job a la vez
- Daemon: `create_project` en `spawn_blocking`; `PRAGMA wal_checkpoint(TRUNCATE)` al idle y al cierre
- Migración SQLite v4: `ALTER source_path` se omite si la columna ya existe
- Copy: errores de engine en español; biblioteca «Superposiciones»; Still «Rectángulo»; atajos Ctrl+Z / Ctrl+Y en `?`
- Proxy: si el master ya es H.264 ≤960p en MP4/MOV, se reutiliza (hardlink) en vez de reencodificar; decode HW (`-hwaccel`) al generar

### Fixed (previos)
- Timeline: el cabezal se pinta siempre, también en secuencia vacía (reloj de 10 s)
- Inspector: pestañas con scroll vertical; el contenido Clip no se comprime y deja aire entre controles
- Timeline: filmstrip y waveform usan el proxy (no el master `.ts`/GB), claves en ms y cola justa; el poster del catálogo cubre el hueco
- Timeline: el `drawRoundedRect` del clip ya no tapa filmstrip/onda (pincel de +V/+A); costuras entre teselas; «Sin audio» si no hay pista

### Added
- Identidad nativa: loop grabar/importar → Automatizar → pulir en Secuencia → exportar (Acerca de, primeros pasos, empty states)
- Automate: «Abrir en editor» deja el corte en modo Secuencia; botón Exportar corte; nombres de preajuste en español
- Tests: `automate_labels_test` (etiquetas ES de preajuste y paso)
- NLE CapCut-class: grafo `transition`/`filters`/`transform`/`keyframes`, pila de filtros, xfade con duración, compositor de secuencia, LUT/chromakey, pegatinas, PiP +V
- Tests: `effect_catalog`, `keyframe_math`, `composition_resolve`, `transition_blend`
- Medios: Supr quita el medio del proyecto; «Eliminar de disco» solo en el menú, sin atajo
- Timeline lift: quitar clip dejando hueco (Mayús+Supr + menú)
- Preview: envelope de fade in/out por clip; mezcla del primer extra +A que solapa
- Canvas: rehacer (Ctrl+Y / Ctrl+Mayús+Z) alineado con la línea de tiempo
- Engine FFI: `catch_unwind` en `with_engine` / `init` / `proxy_pending_count` / `open_project` (panic → `last_error`, no aborta Qt)
- Export: sandbox de `composition.background` (path bajo `data_root`, hex allowlist)
- Export: no arranca mientras hay duraciones placeholder de drop
- Export extras: `afade`/`atempo` en +A; `setpts` de velocidad en +V

### Changed
- Splitters: el divisor preview/timeline ya no es un `QSplitter` (barra invisible
  en reposo, acento al hover; el timeline cambia de alto al arrastrar).
  Catálogo/inspector siguen en `StudioSplitter`.
- Foto: editor en ventana satélite (tecla 7); el rail del NLE tiene 6 módulos y no oculta timeline/inspector
- Daemon n8n: GET SQLite en `spawn_blocking`; import multipart a disco por chunks (tmp se borra al terminar)
- Timeline media cache: LRU de waveforms (32 claves, como filmstrips); re-touch no duplica la cola
- Preview: `syncTitleAnimPreview` no recorre el span en cada tick si anim-in/out está apagado
- Preview: mix +A no reconstruye `lavfi-complex` en cada tick (solo path/gain/seek)
- Copy de export: huecos se rellenan con el fondo de composición

### Added (histórico v1)
- First-run accionable: instalar sidecars o posponer; Doctor con bed.mp3
- Automate fail-closed: Whisper/ASR, bed-music conserva vídeo, ZIP honesto
- Abrir en editor: un clip, módulo Editar, SRT del job
- Review C: persistencia keep/in/out, exports en `exports/{job_id}/`
- Timeline: `sourceIn` + `masterPath`; split/ripple linked A/V
- Preview: proxy con audio, subtítulos mpv, look eq en mpv
- Preview fluido: proxy CFR 30 fps (corrige VFR/DTS de grabaciones móviles); no aplicar `vf=eq` en look identidad
- Export: aspecto 9:16/1:1 por altura, drawtext por rect, skip placeholder SRT
- Captura: wf-recorder sin `-p` falso; stop SIGTERM
- Disco: picker de carpeta scanRoot
- install-user + setup-sidecars generan bed.mp3; doctor comprueba zip
- `enqueue_job(..., skip_bed)` omite cama de música cuando el checkbox está off

### Changed
- Preset por defecto: Talking Head (completo); MVP renombrado
- TTFPS en status bar
- UX honesty: rail Auto/Editar/Subs/Captura; copy ES; trim A/V; Automate drop real
- Timeline visible: solo Vídeo + Audio; canvas solo títulos; Inspector sin FX/Rot
- JobCard es el progreso; cola es historial; Revisión solo con `awaiting_review`
- Captura auto-selecciona el clip en Automate; atajos no roban campos de texto

### Ops
- GitHub Actions workflow with `ci-smoke.sh`
- Flatpak manifest + CI lint (build local)
- `bench-scrub.sh` for manual proxy seek checks
