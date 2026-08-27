# Video Studio — identidad nativa

Promesa, loop y no-goals del binario Qt (`feat/linux-native-studio`). Chrome y honesty: [ux-honesty.md](ux-honesty.md). Build / SLA: [linux-native.md](linux-native.md).

## Promesa

De la grabación al corte publicable: automatiza lo repetitivo, pule en la línea de tiempo. Todo en local, en Linux.

Un proyecto, dos velocidades: **Automatizar** recorta silencios, subtítulos y clips; el **NLE** (Secuencia) es donde se revisa y se exporta. Auto no es la pantalla de inicio.

## Para quién

Creador en solitario en Linux que graba talking-head, podcast o pantalla y no quiere una suscripción tipo CapCut Pro / Descript. El timeline está para gusto y precisión, no para construir un Premiere.

## Loop

1. **Grabar o importar** — Medios, drop, o rail Grabar (PipeWire / Portal). Al terminar una captura se abre Auto con el recorte seleccionado.
2. **Automatizar** — preajuste (vídeo hablado, silencio, subtítulos, podcast, momentos destacados). La tarea corre en segundo plano.
3. **Pulir** — «Abrir en editor» deja el MP4 en la línea de tiempo y activa **Secuencia** (el corte exportable). Subtítulos van a Textos (tecla 3) sin cambiar de rail.
4. **Exportar** — Ctrl+E o «Exportar corte»: concat FFmpeg de pista 0 + look + títulos + SRT + transiciones.

## Qué no es (v1)

- Prompt → vídeo, plantillas cloud, SaaS, colaboración, facturación.
- Clon de DaVinci / Premiere (color de cine, máscaras polígono libres).
- Auto como home: el arranque es Medios; el acelerador es el módulo 6.

## Norte

**TTFPS** — tiempo de pared desde soltar un talking-head de ~20 min hasta un MP4 vertical con subtítulos listo para publicar, en un portátil medio, con Whisper local. Se registra en la barra de estado («Último Auto»).
