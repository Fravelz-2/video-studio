<p align="center">
  <a href="README.md">Español</a> · <a href="README.en.md">English</a>
</p>

<h1 align="center">Video Studio</h1>

<p align="center">
  <img src="assets/readme-hero.jpg" alt="Black and violet banner of the video editor" width="100%">
</p>

<p align="center">An ambitious web editor. Another person still cannot open it and edit with confidence.</p>

A monorepo with web, worker, and database, CI in `ci.yml`, site at [video-studio-nu.vercel.app](https://video-studio-nu.vercel.app). It is far from an editor someone else would use to finish a video.

<p align="center">
  <a href="https://github.com/FraVelz/video-studio/actions/workflows/ci.yml"><img src="https://github.com/FraVelz/video-studio/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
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

## Features

- Web, worker, and shared packages.
- CI in `ci.yml` and a `pnpm test` script.
- Private, no license, and far from an editor another person can trust.

> [!NOTE]
> There is a second workflow, `react-doctor.yml`. The badge above is the main CI.

## Tech stack

- **Next.js and React** — the editor.
- **Prisma** — the monorepo database.
- **pnpm** — workspace, `pnpm dev`, and `pnpm worker`.

## Quick start

```bash
cp .env.example .env
pnpm install
pnpm dev
```

> [!IMPORTANT]
> You need `.env` from `.env.example`, and `pnpm db:push` when the local database does not exist yet.

## Usage

`pnpm test` runs the suite. `pnpm worker` starts the worker. `pnpm smoke:library` is one of the repo smokes, not a tour of the editor.

Auto captions use faster-whisper through the worker (model in `storage/models/whisper`, `pip install -r apps/worker/python/requirements.txt`). Without a worker, as on Vercel, Whisper runs in the browser and downloads the model on first use.

> [!TIP]
> To generate a short on this machine, the kit is video-agent. This repo is the web editor.

## Contributing

> [!CAUTION]
> Do not hand it to another person to edit a video. It does not give that confidence yet.

Repository by [FraVelz](https://github.com/FraVelz). Private repository.

> [!WARNING]
> Do not commit `.env`. The database and the keys stay local.

## License

This repository does not include a license file.
