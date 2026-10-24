---
name: publish-copy
description: >-
  Use when the user wants YouTube/Instagram/TikTok title, description, or tags
  for a channel video; when they say empaquetar, copy de publicación, SEO,
  hashtags, o publicar el texto del video.
---

# publish-copy

Genera **título, descripción y tags/hashtags** listos para publicar un video del estudio en YouTube, Instagram y TikTok.

Habla en español. No inventes hechos del video ni del canal. No subas el video.

## Resolver canal y proyecto

1. Tool MCP `list_channels` y, si existe, `read_agent_file` con `channels/<slug>.md`.
2. **Canal:** el que el usuario nombre (slug o marca). Si no está claro y hay varios candidatos, pregunta una vez.
3. **Proyecto / video:** slug del brief (`apps/linux-studio/agent/briefs/<slug>.md`), del proyecto en `~/Videos/canales/<canal>/projects/<slug>/`, o el que se mencione. Si no hay slug, pregunta.
4. Fuentes locales (en este orden, lo que exista):
   - `apps/linux-studio/agent/briefs/<slug>.md` (Oficio, narración, titular, CTA)
   - `apps/linux-studio/agent/channels/<canal>.md` (tono, vetos)
   - `~/Videos/canales/<canal>/projects/<slug>/notes.md`
5. Si falta contexto factual (nombres, cifras, ángulo, fecha): **busca en internet** fuentes serias o **pregunta al usuario**. No inventes. Marca estatus (`hecho` / `en trámite` / `atribución`) cuando el canal sea de noticias.

## Adaptar al canal

- Respeta tono y «Qué no» de `channels/<canal>.md`.
- Perspectiva Noticias: factual centro; no firmar como CNE; no clickbait vacío.
- Si el `.md` del canal está vacío, tono neutro del brief; no inventes marca.

## Límites por plataforma

| Plataforma | Título | Descripción | Tags / hashtags |
| --- | --- | --- | --- |
| YouTube | ≤100 caracteres; gancho concreto | 2–4 párrafos + bullets opcionales + CTA/URL del brief si existe | 8–15 tags (palabras/frases, sin `#`) |
| Instagram | 1 línea fuerte (puede coincidir con YT o más corta) | Caption ≤2200; primeras 125 chars = gancho; salto de línea; CTA | 8–15 hashtags al final o en bloque separado |
| TikTok | Caption corta (gancho + 1 dato); ≤150 ideal | Misma caption o variante más corta | 3–5 hashtags relevantes (no spam) |

Idioma: español (Colombia si el canal es CO). Sin emojis salvo que el canal lo pida en sus notas.

## Salida

```markdown
## Canal / proyecto
- Canal: …
- Proyecto: …
- Fuente: brief / notes / web (links si buscaste)

## YouTube
**Título:** …
**Descripción:**
…
**Tags:** tag1, tag2, …

## Instagram
**Título / primera línea:** …
**Caption:**
…
**Hashtags:** #… #…

## TikTok
**Caption:**
…
**Hashtags:** #… #…
```

Opcional al final: 2–3 **variantes de título** YouTube si el gancho es ambiguo.

## Qué no hacer

- No inventar cifras, cargos ni citas.
- No reutilizar copy de otro canal.
- No crear archivos salvo que el usuario pida guardar.
- No subir ni publicar; solo copy.
