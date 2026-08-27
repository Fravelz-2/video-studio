# Linux Studio — Changelog

## Unreleased

### Added
- Jobs: al arrancar, las tareas `running` huérfanas pasan a fallidas («La tarea se interrumpió») y se pueden reintentar; cancelar mata solo el grupo de ese job y borra su `tmp/`
- Captura: checkbox «Grabar micrófono» (wf-recorder `-a`, ffmpeg pulse); aviso si el modo no graba sonido; cámara = vista previa salvo overlay v4l2 con ffmpeg
- Secuencia: look, filtros baratos y máscara rect/elipse en el compositor (tope 6 capas); LUT/chromakey/360 siguen en Medio y export
- Preview: mezcla de hasta 3 pistas +A que solapan (`amix`); slider «Volumen de música» (`mix.music`) en Textos/Audio
- Export: PiP +V con filtros/máscara/360/fades; `rangeIn`/`rangeOut` recorta overlays y +A; concat `-c copy` si el corte es plano
- Undo de composición (look, fondo, mix, animación de títulos) si no hay undo de timeline/canvas
- Inspector: `AccessibleName` en Color, Clip, máscara; descripción de mute/lock en la línea de tiempo
- Masters grandes (~10 GB): el clip pasa al proxy 540p al terminar; mpv restaura demuxer 64 MiB tras captura y escala el master a 540 mientras no hay proxy; Secuencia deja ver mpv en la capa base (compositor = xfade/PiP)

### Fixed
- Export: clip con path vacío o archivo ausente aborta con lista, no se salta en silencio
- Automate: timeout de silence-detect proporcional a la duración (suelo 120 s, tope 30 min); Whisper con tope 30 min
- Concat con filter graph usa la misma lista de encoders HW que un segmento
- Retry de job: los pasos `done` se conservan; solo se reencolan el fallido y los posteriores
- Proxy: tras 3 fallos no se reencola en caliente (pausa 45 s)
- Import: confirmación si un archivo a copiar pesa ≥ 200 MiB
- Timeline: la onda usa el proxy de studio (`/proxies/`) en vez de decodificar el master de varios GB

### Changed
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
