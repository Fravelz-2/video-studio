<p align="center">
  <a href="README.md">Español</a> · <a href="README.en.md">English</a>
</p>

<h1 align="center">Video Studio</h1>

<p align="center">
  <img src="assets/readme-hero.jpg" alt="Banner negro y violeta del editor de video" width="100%">
</p>

<p align="center">Editor web ambicioso. Todavía no lo abre otra persona con confianza.</p>

Monorepo con web, worker y base, CI en `ci.yml`, sitio en [video-studio-nu.vercel.app](https://video-studio-nu.vercel.app). Está lejos de un editor que alguien más use para cerrar un video.

<p align="center">
  <a href="https://github.com/FraVelz/video-studio/actions/workflows/ci.yml"><img src="https://github.com/FraVelz/video-studio/actions/workflows/ci.yml/badge.svg" alt="Estado de CI"></a>
</p>

<p align="center">
  <a href="https://skillicons.dev">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://skillicons.dev/icons?i=nextjs,react,ts,prisma,pnpm,githubactions&theme=dark&perline=6">
      <source media="(prefers-color-scheme: light)" srcset="https://skillicons.dev/icons?i=nextjs,react,ts,prisma,pnpm,githubactions&theme=light&perline=6">
      <img alt="Next.js, React, TypeScript, Prisma, pnpm, GitHub Actions" src="https://skillicons.dev/icons?i=nextjs,react,ts,prisma,pnpm,githubactions&perline=6">
    </picture>
  </a>
</p>

## Características

- Web, worker y paquetes compartidos.
- CI en `ci.yml` y script `pnpm test`.
- Privado, sin licencia, y lejos de un editor confiable para otra persona.

> [!NOTE]
> Hay un segundo workflow, `react-doctor.yml`. El badge de arriba es el CI principal.

## Tecnologías

- **Next.js y React** — el editor.
- **Prisma** — la base del monorepo.
- **pnpm** — workspace, `pnpm dev` y `pnpm worker`.

## Inicio rápido

```bash
cp .env.example .env
pnpm install
pnpm dev
```

> [!IMPORTANT]
> Hace falta `.env` desde `.env.example`, y `pnpm db:push` cuando la base local todavía no existe.

## Uso

`pnpm test` corre la suite. `pnpm worker` levanta el worker. `pnpm smoke:library` es uno de los humos del repo, no un tour del editor.

Los subtítulos automáticos usan faster-whisper a través del worker (modelo en `storage/models/whisper`, `pip install -r apps/worker/python/requirements.txt`). Sin worker, como en Vercel, Whisper corre en el navegador y descarga el modelo la primera vez.

> [!TIP]
> Para generar un short en esta máquina, el kit es video-agent. Este repo es el editor web.

## Contribuir

> [!CAUTION]
> No lo entregues para que otra persona edite un video. Todavía no da esa confianza.

Repositorio de [FraVelz](https://github.com/FraVelz). Repositorio privado.

> [!WARNING]
> No subas `.env`. La base y las claves se quedan en local.

## Licencia

Este repositorio no incluye un archivo de licencia.
