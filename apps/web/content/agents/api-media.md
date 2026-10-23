---
title: API — Media
---

# Media

## `GET /api/media/:assetId`

Stream del fichero fuente del asset (`Accept-Ranges: bytes`). Útil para preview en el editor o para que un agente lea el binario original.

Auth: header Bearer **o** `?token=` (necesario en elementos HTML de media).

```bash
curl -fsS -H "Authorization: Bearer $TOKEN" \
  -o source.bin "$BASE/api/media/$ASSET_ID"
```

Para artefactos de un job (MP4 final, SRT, etc.) usa [Exports](/docs/api/exports), no esta ruta.
