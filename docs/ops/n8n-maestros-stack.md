# Stack n8n + Video Studio (Maestros del Fútbol)

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Motor **local always-on**. No usar `https://video-studio-nu.vercel.app/` como API (DB efímera, sin worker).

n8n is an **HTTP** consumer of `/api/*` (Header Auth + `STUDIO_API_TOKEN`). Cursor / Claude / Codex use the sibling **MCP** server (`pnpm mcp`) — same API, same token. Do not rewrite these workflows to MCP. See [mcp.md](mcp.md).

## Puertos

| Servicio | Puerto | Notas |
| --- | --- | --- |
| Video Studio (Next) | **3010** (recomendado) o **3000** | Evita choques si editas en otro `:3000` |
| Worker FFmpeg | proceso aparte | `pnpm worker` — necesario para jobs/export |
| n8n | **5678** | UI + webhooks |

Si el studio del canal ya corre en `:3000`, usa `BASE=http://127.0.0.1:3000`. Para aislar desarrollo vs automatización, arranca un segundo studio en `3010`.

## Variables

```bash
export STUDIO_BASE_URL=http://127.0.0.1:3010   # o BASE=… / :3000
export TOKEN="$STUDIO_API_TOKEN"    # mismo valor que NEXT_PUBLIC_STUDIO_API_TOKEN
```

En n8n: credential **Header Auth** nombre `Video Studio` → header `Authorization` → valor `Bearer <STUDIO_API_TOKEN>`.

## Arranque manual

```bash
cd /path/to/WEB-Video-Studio
PORT=3010 pnpm dev   # terminal 1
pnpm worker          # terminal 2
# n8n ya en :5678 (Docker) o: npx n8n
```

Smoke auth:

```bash
curl -sS -o /dev/null -w "%{http_code}\n" \
  -H "Authorization: Bearer $TOKEN" \
  "$BASE/api/templates"
# esperado: 200
```

## Plantilla Maestros

- Id: `tpl_user_maestros_day4`
- Variables API: `texto`, `video` (solo **slot 0**)
- Seed (una vez por DB):

```bash
cd apps/worker
pnpm exec tsx scripts/seed-maestros-day4.ts
pnpm exec tsx scripts/create-maestros-user-template.ts
```

## Workflows

| Archivo | Uso |
| --- | --- |
| `n8n/workflows/maestros-clip-to-project.json` | Diario 11:00 Bogotá + manual: inbox → proyectos |
| Playbook curl | `/docs/playbook/maestros` |
| Smoke shell | `./scripts/n8n-maestros-smoke.sh /ruta/clip.mp4 "Título"` |
| Multi-clip | `apps/worker/scripts/batch-maestros-from-folder.ts` |

Id en n8n: `wf_maestros_clip_to_project`. El JSON del repo está **inactivo** (`"active": false`); activarlo solo en la instancia n8n.

### Importar / actualizar en n8n

```bash
docker exec n8n n8n import:workflow \
  --input=/data/video-studio/n8n/workflows/maestros-clip-to-project.json \
  --projectId=3uUMo04nvbbITG7O
docker exec n8n n8n publish:workflow --id=wf_maestros_clip_to_project
# reinicia n8n para que el schedule tome efecto
cd ~/n8n && docker compose restart n8n
```

O UI: Workflows → Import from File → mismo JSON.

## Persistencia al boot

1. **systemd** en host, o
2. **docker compose** (`docker-compose.n8n-studio.yml`) para n8n; studio/worker con `pnpm` en host hasta tener Dockerfile.

## Checklist canal

- [ ] `STUDIO_BASE_URL` / `BASE` + token en n8n
- [ ] Template `tpl_user_maestros_day4` responde 200
- [ ] Worker vivo si exportas
- [ ] Smoke OK
- [ ] Workflow importado y ejecutado una vez

## Inbox del canal (diario 11:00)

Carpeta host (montada en n8n):

`~/Videos/canales/maestros-del-futbol/videos` → `/data/maestros/videos`

Workflow n8n **Maestros — carpeta videos → proyectos**:

- **Schedule:** todos los días a las **11:00** (`America/Bogota`)
- **Manual:** botón Test/Execute en n8n si quieres forzar una corrida
- Cada `.mp4` (etc.) → un proyecto (`tpl_user_maestros_day4`, slot 0) + `editUrl`

Requisitos a las 11:00:

1. n8n arriba (`docker compose` en `~/n8n`, `restart: unless-stopped`)
2. Video Studio en `STUDIO_BASE_URL` (default `:3010`, `pnpm dev`) — sin eso el job falla al llamar la API
3. Videos en la inbox (si está vacía, la corrida termina OK sin crear proyectos)

Script interno: `scripts/n8n-maestros-folder.mjs` (Node dentro del contenedor n8n).

## Docker n8n (este host)

Compose: `/home/fravelz/n8n/docker-compose.yml`

- `network_mode: host` — alcanza el studio en `127.0.0.1:3000` (Next usa `-H 127.0.0.1`).
- Montajes:
  - `~/Videos/canales/maestros-del-futbol/videos` → `/data/maestros/videos`
  - repo Video Studio → `/data/video-studio` (scripts + `.env` token)

