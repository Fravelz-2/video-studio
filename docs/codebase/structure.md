# Codebase structure

## Monorepo layout (target)

```text
video-studio/
  apps/
    web/                 # Next.js App Router
      app/
        page.tsx         # Automate home
        edit/[id]/
        api/
      components/
      lib/
    worker/              # Job polling process
      src/
        index.ts
        steps/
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
        filters/
  storage/               # runtime media (gitignored content)
    uploads/
    exports/
    thumbs/
    tmp/
    logs/
    models/
  docs/                  # this documentation tree
  prisma/                # schema when added
  package.json           # pnpm workspaces root
  pnpm-workspace.yaml
  .env.example
  README.md              # how to run (not product vision)
```

## Dependency direction

```text
web ──► core
worker ──► core
worker ──► media
media ──► (no core React; may import types only from core)
web ──X──► media   (forbidden)
```

## Naming

- Packages: `@video-studio/<name>`
- Files: `kebab-case.ts` for modules; `PascalCase.tsx` for components
- Pipeline step modules: `steps/silence-cut.ts` matching `PipelineStepKey`

## Storage

Never import from `storage/` in committed source except via `STORAGE_ROOT` env. Commit `.gitkeep` only.
