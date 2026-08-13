---
title: Auth
---

# Auth

Las rutas `/api/*` aceptan **sesión Supabase** (UI Google) o el **token de máquina** (n8n / local).

## Variables

| Env | Dónde |
| --- | --- |
| `STUDIO_API_TOKEN` | Servidor (n8n / local). Opcional si hay Supabase. |
| `NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY` | Solo local/n8n (mismo valor que el token). **No** en Vercel prod. |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Google OAuth |

Si no hay token ni Supabase, la API responde **503**.

## Cómo autenticarse

**UI (producción):** cookie de sesión tras `/login` (Google).

**Máquina / n8n:**

```http
Authorization: Bearer <STUDIO_API_TOKEN>
```

**Media** (`<img>` / `<video>`): cookies same-origin, o `?token=` con el token de máquina.

## Planes

Cuentas Google nacen **Gratis**. El operador activa Pro:

```bash
pnpm user:set-plan --email you@gmail.com --plan pro
```

Límites: ver [cloud-accounts](/docs) / `docs/ops/cloud-accounts.md`. Error de cuota: **403** `{ code: "plan_limit", plan, limit }`.

## Errores

| Status | Cuerpo típico | Causa |
| --- | --- | --- |
| 503 | `{ "error": "Auth is not configured …" }` | Sin token ni Supabase |
| 401 | `{ "error": "Unauthorized" }` | Sesión/token inválido |
| 403 | `{ "code": "plan_limit", … }` | Tope Gratis/Pro |
| 429 | `{ "error": "rate limit exceeded" }` | Mutaciones; `Retry-After` |

## Ejemplo (token máquina)

```bash
export TOKEN="$STUDIO_API_TOKEN"
export BASE="http://127.0.0.1:3000"

curl -sS -H "Authorization: Bearer $TOKEN" "$BASE/api/me" | jq .
```

`/docs` no requiere auth.
