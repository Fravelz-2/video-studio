# Video Studio MCP

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Local MCP server (`apps/mcp`) that wraps the existing HTTP API. Same token as n8n. Not a second backend.

**Do not deploy this on Vercel.** Jobs need `pnpm worker` (local or Railway). Same rule as [n8n maestros](n8n-maestros-stack.md).

## Consumers

| Client | Transport | Notes |
| --- | --- | --- |
| Cursor / Claude Desktop / Codex | stdio (`pnpm mcp`) | Project config: `.cursor/mcp.json` |
| Other MCP hosts | Streamable HTTP `http://127.0.0.1:8788/mcp` | `pnpm mcp:http` |
| n8n / curl / smokes | HTTP `/api/*` | Sibling consumer — do not rewrite n8n to MCP |

## Env

Loaded from repo `.env` (never commit the token):

```bash
STUDIO_API_TOKEN=…          # required
STUDIO_BASE_URL=http://127.0.0.1:3000   # optional
MCP_HTTP_PORT=8788          # optional, HTTP mode only
```

## Start

```bash
pnpm dev      # terminal 1 — Next on 127.0.0.1:3000
pnpm worker   # terminal 2 — FFmpeg / ASR jobs
pnpm mcp      # stdio (Cursor spawns this via .cursor/mcp.json)
# or:
pnpm mcp:http # http://127.0.0.1:8788/mcp
```

## Claude Desktop / Codex

Claude Desktop `claude_desktop_config.json` (adjust repo path):

```json
{
  "mcpServers": {
    "video-studio": {
      "command": "pnpm",
      "args": ["mcp"],
      "cwd": "/absolute/path/to/WEB-Video-Studio"
    }
  }
}
```

Codex CLI / app: register the same stdio command (`pnpm mcp` from the repo root). Token comes from `.env`, not the MCP config.

## Tools (v1)

Primitives: `studio_me`, `list_presets`, `list_projects`, `get_project`, `create_project`, `list_templates`, `upload_asset`, `create_project_from_template`, `apply_project_variables`, `create_job`, `get_job`, `wait_for_job`, `cancel_job`, `retry_job`, `resume_job`, `download_export`.

Playbooks: `run_talking_head`, `run_long_clips`, `run_maestros_clip`.

Prompts: `talking-head-short`, `long-clips`, `maestros-clip`, `maestros-batch` (batch = N × `run_maestros_clip`).

Resources: `studio://me`, `studio://presets`, `studio://projects`, `studio://templates`, `studio://project/{id}`, `studio://job/{id}`.

## Manual smoke

Needs studio + worker running and `storage/fixtures/sample.mp4` (or `pnpm fixture`).

```bash
pnpm smoke:mcp
# optional skip when studio is down:
SMOKE_MCP_SKIP=1 pnpm smoke:mcp
```

Exercises the same HTTP client playbook as MCP `run_talking_head` (upload → job → wait). Does **not** require `pnpm mcp:http` transport.

From Cursor (with this MCP enabled): ask the agent to call `run_talking_head` or `run_long_clips` with `filePath` pointing at `storage/fixtures/sample.mp4`.

Hermetic `pnpm smoke:talking-head` still bypasses HTTP (in-process worker). It does **not** exercise MCP.

## Out of scope

OAuth / public remote MCP, Cloudflare Workers MCP, OpenAPI generator, in-app Studio AI chat, rewriting n8n workflows.
