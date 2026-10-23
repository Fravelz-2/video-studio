# Video Studio


Editor de video en el navegador, con automatización primero y línea de tiempo después. Monorepo privado: la web, el worker de media y los paquetes compartidos.

| | |
| --- | --- |
| Autor | [Fravelz](https://github.com/FraVelz) |
| Licencia | No hay archivo de licencia en el repositorio. |
| Sitio | https://video-studio-nu.vercel.app |

## Tecnologías

- Next.js, React, TypeScript
- Prisma
- FFmpeg
- pnpm, Node 22+

## Estructura base

Esqueleto del repositorio. El contenido interno cambia; estas piezas se mantienen.

```text
apps/
  web/        editor
  worker/     trabajos de media
  mcp/        servidor para agentes
packages/
  core/       dominio
  db/         acceso a datos
  media/      media
prisma/       esquema
n8n/          automatizaciones
docs/         notas
scripts/      tareas
storage/      datos locales
```

## Puesta en marcha

Hace falta FFmpeg en el PATH.

```bash
pnpm install
cp .env.example .env
pnpm db:generate
pnpm dev
```

En otra terminal: `pnpm worker`.
