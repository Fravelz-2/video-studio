---
title: Playbook — Maestros batch (2–4 clips)
---

# Playbook: Maestros — carpeta → varios proyectos

`from-template` solo rellena slot 0. Para 2–4 clips usa el batch script.

```bash
cd apps/worker
pnpm exec tsx scripts/batch-maestros-from-folder.ts \
  --dir=/home/fravelz/Videos/otros/instagram/futbol \
  --per=4 \
  --template=tpl_user_maestros_day4
```

Dry-run: añade `--dry-run`. Manifest en `storage/tmp/maestros-batch-*.json`.

## Desde n8n (Option A)

Local File Trigger → Execute Command (comando de arriba) → notificar `editUrl`s.

## Option B (futuro)

`POST /api/projects/from-maestros-batch` — no implementado aún.
