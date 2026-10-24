# h3n

Sample del agente. No está asignado a un canal.

**Formato:** 1080×1920, ~28 s, narración es-MX.

**Idea:** `h3n` es un numerónimo de *helen*: letra inicial `h`, 3 caracteres intermedios (`e l e`), letra final `n`.

## Narración

¿Qué significa hache tres ene? El nombre real es Helen. Hache es la letra inicial. Ene es la letra final. En el medio hay tres caracteres: e, ele, e. Por eso el número es tres. Se junta todo: hache, más tres, más ene. Hache tres ene es la abreviatura de Helen.

## Render

```bash
tools/.venv/bin/python tools/narrate.py --brief briefs/h3n.md --out /tmp/h3n-narration.mp3
tools/.venv/bin/python tools/render_short.py --preset h3n
```

Salida: `videos/h3n-helen.mp4`.
