---
title: Agent docs
---

# Agent docs

Guías para que un agente (o un humano) opere **Video Studio**: subir media, lanzar presets de automatización y descargar el pack de export.

**Agentes (Cursor, Claude, Codex):** usa el [MCP](/docs/mcp). **n8n / curl:** HTTP + token.

## Cómo empezar

1. Studio + worker locales: `pnpm dev` y `pnpm worker` (ver README del monorepo).
2. Configura `STUDIO_API_TOKEN` (y el mismo valor en `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` para la UI).
3. Agentes: conecta [MCP](/docs/mcp) (`pnpm mcp`). Máquinas: lee [Auth](/docs/auth).
4. Ejecuta el playbook [Talking Head → Short](/docs/playbook/talking-head-short) o [Maestros](/docs/playbook/maestros) — vía MCP tools o HTTP.
5. Usa la [referencia API](/docs/api) cuando necesites otros endpoints (n8n).

## Índice

| Doc | Uso |
| --- | --- |
| [MCP](/docs/mcp) | Tools / prompts para agentes (preferido) |
| [Auth](/docs/auth) | Bearer / `?token=`, 401, 503 |
| [Playbook: Talking Head → Short](/docs/playbook/talking-head-short) | Flujo feliz API-first |
| [Playbook: Maestros (1 clip)](/docs/playbook/maestros) | Clip → plantilla canal |
| [Playbook: Maestros batch](/docs/playbook/maestros-batch) | Carpeta MP4 → varios proyectos |
| [API overview](/docs/api) | Tabla de endpoints |
| [Projects](/docs/api/projects) | CRUD + from-prompt |
| [Assets](/docs/api/assets) | Upload multipart |
| [Jobs](/docs/api/jobs) | Pipeline / poll / retry |
| [Exports](/docs/api/exports) | Descargar artefactos |
| [Presets](/docs/api/presets) | Listar pipelines |
| [Media](/docs/api/media) | Stream de archivos |

## Reglas

- Preferir **MCP** (agentes) o **API HTTP** (n8n); no automatizar la UI del editor.
- El browser / el agente **no** inventan comandos FFmpeg: solo mutan proyecto y encolan jobs.
- El worker local (`pnpm worker`) debe estar corriendo o los jobs se quedan en `queued`.
