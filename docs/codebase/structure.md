# Codebase structure

## Monorepo layout (target)

```text
video-studio/
  apps/
    web/                 # Next.js App Router
      src/app/
        page.tsx         # Studio draft — Automate-first (homeMode / IA)
        edit/[id]/
        login/  photo/  docs/  auth/callback/
        api/
      components/
      lib/
    worker/              # Job polling process
      src/
        index.ts
        steps/
    mcp/                 # MCP stdio + localhost HTTP (wraps /api/*)
      src/
  packages/
    core/                # @video-studio/core
      src/
        types.ts
        mutators/
        presets/
        schemas/
    media/               # @video-studio/media
      src/
        ffmpeg.ts
        probe.ts
    db/                  # @video-studio/db — Prisma client + R2 + storage paths
  storage/               # runtime media (gitignored content)
    uploads/
    exports/
    thumbs/
    tmp/
    logs/
    models/
  docs/                  # this documentation tree
  prisma/                # schema.prisma (postgresql)
  package.json           # pnpm workspaces root
  pnpm-workspace.yaml
  .env.example
  README.md              # how to run (not product vision)
```

## Dependency direction

```text
web ──► core
web ──► db
worker ──► core
worker ──► media
worker ──► db
mcp ──► HTTP /api/* only (no db/core)
media ──► (types only from core)
db ──► prisma generated client
web ──► media      # exceptional: local posters / timeline-preview only (501 on Vercel)
```

## Naming

- Packages: `@video-studio/<name>`
- Files: `kebab-case.ts` for modules; `PascalCase.tsx` for components
- Pipeline step modules: `steps/silence-cut.ts` matching `PipelineStepKey`

## Storage

Never import from `storage/` in committed source except via `STORAGE_ROOT` env. Commit `.gitkeep` only.
