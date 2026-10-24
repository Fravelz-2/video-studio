---
name: video-studio-mcp
description: >-
  Drive the Linux Video Studio engine from Cursor through the local stdio MCP
  video-studio-mcp. Use when the user asks to automate a short, enqueue a
  preset, import media, read a brief, deliver an export to a channel, or when
  they mention video-agent.
---

# Video Studio MCP

El repo `video-agent` ya no existe. El engine es `apps/linux-studio`. El agente entra por el binario local `video-studio-mcp` (stdio). No hay servidor HTTP para esto: el daemon de `:9473` sigue siendo solo n8n.

Antes de encolar, lee `.cursor/skills/crafting-verticals/SKILL.md` si el trabajo es un short o un reel.

## Arranque

El servidor está en `.cursor/mcp.json`. Binario: `apps/linux-studio/target/release/video-studio-mcp`, lanzado por `scripts/video-studio-mcp.sh`. Si falta, `./scripts/build-release.sh` dentro de `apps/linux-studio`.

## Tools

- `list_presets`, `doctor`, `list_projects`, `create_project`, `open_project`
- `import_asset` (referencia por defecto), `enqueue_job`, `job`, `list_jobs`, `cancel_job`
- `get_timeline`, `save_timeline`, `project_captions`, `export_timeline`
- `list_channels`, `deliver_to_channel`
- `list_agent_files`, `read_agent_file`

`enqueue_job` escribe en la cola compartida (`~/.local/share/video-studio`). Si la app está abierta, ella corre FFmpeg (`worker: app-or-daemon`). Si no, este proceso es el líder.

Presets: `silence-only`, `captions-only`, `talking-head-short-mvp`, `talking-head-short`, `podcast-clips`, `long-highlights`.

## Briefs y canales

- Notas de canal: `apps/linux-studio/agent/channels/<slug>.md`
- Briefs: `apps/linux-studio/agent/briefs/`
- Catálogo de rutas: `apps/linux-studio/agent/channels.json`
- Entrega: `deliver_to_channel` copia a `~/Videos/canales/<canal>/projects/<slug>/exports/`

No renderices con scripts de Python aparte. No busques `~/Videos/video-agent`.
