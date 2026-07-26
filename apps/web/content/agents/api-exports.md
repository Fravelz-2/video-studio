---
title: API — Exports
---

# Exports

## `GET /api/exports/:jobId/:file`

Descarga un artefacto generado por el worker para ese job.

### Allowlist de `:file`

| Archivo | Uso |
| --- | --- |
| `output.mp4` | Vídeo final |
| `captions.srt` | Subtítulos |
| `copy.json` | Copy / hashtags |
| `cover.jpg` | Thumbnail |
| `clips.zip` | Pack multi-clip |
| `script.json` | Script (prompt→video) |

Cualquier otro nombre → **403** `forbidden`. Ausente en disco → **404**.

Busca primero en el dir de exports del job y luego en thumbs.

```bash
curl -fsS -H "Authorization: Bearer $TOKEN" \
  -o output.mp4 "$BASE/api/exports/$JOB_ID/output.mp4"

# equivalente para <video src>:
# $BASE/api/exports/$JOB_ID/output.mp4?token=$TOKEN
```

Headers de respuesta útiles: `Content-Type`, `Content-Disposition: attachment`.
