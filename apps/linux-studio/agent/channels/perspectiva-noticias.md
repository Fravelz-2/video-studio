# Perspectiva Noticias (CO Política Centro)

Notas vivas de este canal. El agente las lee antes de brief, narración o montaje.
Solo entra lo que el usuario dicte. No inventar.

## Tono y voz

Factual centro. Somos un periódico independiente — **no** el CNE. No firmar ni atribuir el cierre como si fuéramos el CNE u Óscar Benavides.

## Audiencia

## Formato

Reels de noticias con B-roll y subtítulos. El montaje entra por el MCP local de Video Studio (importar, preset, línea de tiempo).

Stills y B-roll: encuadrar al 9:16 (preferir `contain` / letterbox si el asset es horizontal). Dinámica: mini zoom (kenburns) en assets; puede cortar un poco al final del zoom si al inicio se ve entero.

## Qué sí

- Si falta B-roll o un beat se queda corto de visual: buscar y descargar más material (p. ej. `ig-dl`, fuentes oficiales, bancos libres) hacia `raw/` del proyecto o `_inbox-raw/` del canal. Preferir variedad nueva antes de reutilizar.
- Logo **original** con fondo blanco (esquina y endcard). Solo redondear esquinas; no knockout ni placa navy.

## Qué no

- No repetir el mismo recurso (clip, foto, fondo, overlay, SFX) **dentro del mismo video**. Si ya salió una vez, no vuelve a aparecer en otra escena del mismo montaje. Buscar otro archivo o bajar material nuevo.
- No inventar ni meter mockups / piezas / “capturas” de sitio o documentos que no existan o no correspondan al tema del video (ej. home genérico con noticias inventadas). Si no hay asset real acorde, endcard/URL o B-roll real; no fabricar pantalla.
- No quitar ni “limpiar” el fondo del logo (ni watermark ni cierre). Eso corrompe bordes. Usar la imagen con canvas blanco original.
- No crop agresivo de horizontales a full-bleed si deja logos/caras cortados; ajustar proporción al vertical.
- No dejar en locución firmas tipo “se pronunció Óscar Benavides / del CNE” como si Perspectiva fuera esa voz.

## Branding y assets

Logo en `~/Videos/canales/perspectiva-noticias/branding/` — preferir `logo.png` (RGB, fondo blanco).

**Watermark y endcard:** logo original con fondo blanco. Solo esquinas redondeadas (`logo_badge` / `logo_on_white_rounded`). Nunca `knockout_canvas` sobre el logo de marca.

## Notas
