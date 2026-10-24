# curul-afro

Reel vertical para **Perspectiva Noticias**. Locución de estudio (no TTS). B-roll del escrutinio CNE 2026.

**Canal:** perspectiva-noticias  
**Formato:** 1080×1920, ~60 s  
**Titular:** Consejo de Estado suspende la elección de la segunda curul afro que reclamaba LIBRES  
**Versión:** v4

## Oficio

**Promesa:** Quien se queda entiende por qué el Consejo de Estado frenó la segunda curul afro y qué queda pendiente.

**Gancho 0–3 s:** «El Consejo de Estado suspendió…» | titular real sobre grid | institución + consecuencia, no intro genérica.

**Hechos:**

| Claim | Origen | Estatus |
| --- | --- | --- |
| Suspensión provisional de la elección de Winsner Sandoval (segunda curul afro) | locución | locución |
| 72.241 votos | locución | locución |
| El CNE había despojado el escaño al movimiento Libres | locución | atribución |
| Demanda de nulidad / art. 263 de la Constitución | locución | locución |
| Libres: aval de más de 150.000 votos y las dos curules | locución | locución |
| Sandoval no había tenido mayoría; expectativa de jurisprudencia | locución | opinión / locución |

**Arco:** titular → 72.241 → CNE vs Libres → art. 263 → suspende Sandoval → Libres → aval 150.000 → expectativa + marca/URL.

**CTA:** perspectivanoticias.co (endcard; logo original con fondo blanco).

**QA:**

- [x] No inventé cifras, nombres, cargos, fechas ni citas
- [x] Cada claim fuerte tiene origen y estatus
- [x] Gancho 0–3 s concreto (no “hoy les traigo…”)
- [x] Cada escena ilustra lo dicho en ese tramo
- [x] Un solo CTA
- [x] Sin mockup inventado; logo sin knockout; sin firma CNE/Benavides
- [x] Stills contain + kenburns; un archivo = una escena

## Narración

(Locución recortada: sin «del CNE se pronunció Óscar Benavides» — Perspectiva no es el CNE.)

El Consejo de Estado suspendió provisionalmente la elección de Winsner Sandoval, en la segunda curul afro de la Cámara de Representantes, con un total de votos de tan solo 72.241 votos. Frenando la polémica decisión del Consejo Nacional Electoral, CNE, que había despojado de ese escaño al movimiento Libres, el Consejo de Estado intervino bajo la demanda de nulidad electoral, el cual el mismo Consejo de Estado determinó que se violó el artículo 263 de la Constitución Política. ¿Por qué se impuso la demanda? El movimiento Libres es quien representa las comunidades negras, logró el aval de más de 150.000 votos y esta mayoría representaría las dos curules disponibles que tiene la comunidad afro. Winsner Sandoval, quien no había tenido una mayoría de votos para poder tener la curul ante la Cámara de Representantes, fue elegido para la segunda curul afro. Ante ello, solo quedamos en la expectativa sobre qué decisiones ejercerá la jurisprudencia y cuáles son las medidas normativas.

## Concordancia (v4)

| Tiempo | Visual | Por qué |
| --- | --- | --- |
| 0–7.8 s | Titular `05` + grid + zoom | Gancho |
| 7.8–12.1 s | Fallo umbral `11` contain+zoom | 72.241 |
| 12.1–19.6 s | Video CNE `07` + zoom | Decisión CNE |
| 19.6–26.8 s | Art. 263 `12` contain+zoom | Constitución |
| 26.8–32.4 s | Suspende `13` contain | Sandoval en fallo |
| 32.4–38.5 s | Libres/CNE `14` **contain** (no cover) | Proporción 9:16 |
| 38.5–43.3 s | Stat 150.000 | Aval |
| 43.3–51.5 s | Stat Winsner | Sin foto inventada |
| 51.5–60.2 s | Endcard `logo.png` blanco redondeado + URL | CTA |

## Render

```bash
tools/.venv/bin/python tools/assemble_reel.py --timeline briefs/curul-afro-v4.timeline.yaml
```

Salida: `exports/curul-afro-v4.mp4`. Audio: `raw/04-curul-afro-corto-estudio-v4.mp3`.
