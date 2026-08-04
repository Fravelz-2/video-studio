# Stack n8n + Video Studio (Maestros del Fútbol)

Motor **local always-on**. No usar `https://video-studio-nu.vercel.app/` como API (DB efímera, sin worker).

## Puertos

| Servicio | Puerto | Notas |
| --- | --- | --- |
| Video Studio (Next) | **3010** (recomendado) o **3000** | Evita choques si editas en otro `:3000` |
| Worker FFmpeg | proceso aparte | `pnpm worker` — necesario para jobs/export |
| n8n | **5678** | UI + webhooks |

Si el studio del canal ya corre en `:3000`, usa `BASE=http://127.0.0.1:3000`. Para aislar desarrollo vs automatización, arranca un segundo studio en `3010`.

## Variables

```bash
export BASE=http://127.0.0.1:3010   # o :3000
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
| `n8n/workflows/maestros-clip-to-project.json` | MVP: 1 clip → proyecto |
| Playbook curl | `/docs/playbook/maestros` |
| Smoke shell | `./scripts/n8n-maestros-smoke.sh /ruta/clip.mp4 "Título"` |
| Multi-clip | `apps/worker/scripts/batch-maestros-from-folder.ts` |

### Importar en n8n

1. Abrir `http://127.0.0.1:5678`
2. Workflows → Import from File → `n8n/workflows/maestros-clip-to-project.json`
3. Ajustar `BASE` / `VIDEO` / `TEXTO` / `REPO` en **Set inputs**

## Persistencia al boot

1. **systemd** en host, o
2. **docker compose** (`docker-compose.n8n-studio.yml`) para n8n; studio/worker con `pnpm` en host hasta tener Dockerfile.

## Checklist canal

- [ ] `BASE` + token en n8n
- [ ] Template `tpl_user_maestros_day4` responde 200
- [ ] Worker vivo si exportas
- [ ] Smoke OK
- [ ] Workflow importado y ejecutado una vez
