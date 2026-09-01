# API local n8n (Linux studio)

El binario `video-studio-daemon` sirve REST en **127.0.0.1:9473**. n8n es un cliente HTTP con Header Auth. No reutiliza el stack web de `main`.

## Seguridad (resumen)

- Solo **loopback** (también si systemd pasa el FD: se revalida `local_addr`).
- Auth: `Authorization: Bearer …` en todas las rutas; token en `~/.config/video-studio/api-token` con modo **0600**.
- Body HTTP máx. **64 MiB** (uploads grandes: import por `path` en el host).
- Import API: por defecto **referencia** a la ruta del host (`prefer_copy: true` copia junto al `.vstudio`).
- Export/timeline: `masterPath` debe resolverse bajo `data_root` (`~/.local/share/video-studio` o `VIDEO_STUDIO_DATA_ROOT`).

Detalle: [linux-studio-security-design](../../../docs/superpowers/specs/2026-08-20-linux-studio-security-design.md).

## Arranque

```bash
cd apps/linux-studio
./scripts/build-release.sh
./scripts/install-user.sh
systemctl --user enable --now video-studio-daemon.socket
```

El **socket** de systemd escucha `127.0.0.1:9473` (casi sin CPU). El proceso `video-studio-daemon` solo arranca al primer request (n8n/curl) y sale tras **~15 min** sin tráfico y sin jobs `queued`/`running`. El socket sigue activo para el siguiente request.

No uses `enable --now video-studio-daemon.service` a boot: eso deja el daemon siempre encendido (calor / ventiladores).

O en primer plano (sin idle automático):

```bash
export VIDEO_STUDIO_API_TOKEN="…"   # opcional; si falta se crea ~/.config/video-studio/api-token
video-studio-daemon
```

| Variable | Default |
| --- | --- |
| `VIDEO_STUDIO_API_BIND` | `127.0.0.1:9473` (solo loopback; ignorado si hay socket activation) |
| `VIDEO_STUDIO_API_TOKEN` | archivo `~/.config/video-studio/api-token` |
| `VIDEO_STUDIO_DATA_ROOT` | `~/.local/share/video-studio` |
| `VIDEO_STUDIO_DAEMON_IDLE_SECS` | `900` bajo socket activation; `0` desactiva idle; sin socket = sin idle |

n8n: credential **Header Auth** → header `Authorization` → `Bearer <token>`.

Si n8n corre en Docker, usa `host.docker.internal:9473` o `network_mode: host`. El import por `path` exige que el archivo exista en el **host** (mismo filesystem que el daemon). Alternativa: `POST /v1/projects/:id/assets` con `multipart` campo `file`.

GUI y daemon pueden coexistir: un solo proceso gana `worker.lock` y corre FFmpeg. El otro encola jobs en `data_root/jobs/`.

## Endpoints (`/v1`)

Auth: `Authorization: Bearer …` en todas las rutas (sin token → 401).

- `GET /v1/health` — versión, encoder
- `GET /v1/doctor`
- `GET|POST /v1/projects` — listar recientes / `{ "name", "path?" }` (sin `path` escribe `data_root/projects/{nombre}.vstudio`)
- `GET|POST /v1/projects/:id/assets` — listar / `{ "path", "prefer_copy?" }` o multipart
- `GET|POST /v1/projects/:id/jobs` — listar / `{ "asset_id", "preset", "language?", "skip_bed?" }`
- `GET /v1/jobs/:id` — `POST …/cancel` `retry` `resume` (`{ "clips": [...] }`) `review` (`{ "clips": [...] }`)
- `GET /v1/jobs/:id/captions` — SRT del job (`{ "srt" }`)
- `GET /v1/projects/:id/captions` — último transcript del proyecto
- `GET|PUT /v1/projects/:id/timeline` — JSON de `ProjectSession`
- `POST /v1/projects/:id/export` — 202 `{ "id" }`; `GET /v1/exports/:id`; `POST …/cancel`

Presets: `silence-only`, `captions-only`, `talking-head-short-mvp`, `talking-head-short`, `podcast-clips`, `long-highlights`.

## Curl

```bash
TOKEN=$(cat ~/.config/video-studio/api-token)
BASE=http://127.0.0.1:9473
H=(-H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json")

curl -sS "${H[@]}" -d '{"name":"n8n"}' "$BASE/v1/projects"
# pid=…
curl -sS "${H[@]}" -d '{"path":"/ruta/clip.mp4"}' "$BASE/v1/projects/$pid/assets"
# asset_id=…
curl -sS "${H[@]}" -d '{"asset_id":"…","preset":"talking-head-short-mvp"}' \
  "$BASE/v1/projects/$pid/jobs"
# poll GET /v1/jobs/:id hasta status=done
```

Smoke: `./scripts/smoke-api-local.sh`

Workflow de ejemplo para importar en n8n: [n8n-inbox-to-job.json](n8n-inbox-to-job.json).
