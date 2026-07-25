# Maestros del fútbol — day4 en Video Studio

**Date:** 2026-07-25  
**Goal:** Proyecto editable que se acerque al edit Kdenlive (textos, branding, gaps), no solo raw clips.

## Approach

Seed script (`apps/worker/scripts/seed-maestros-day4.ts`):

1. Ingesta 3 clips + logo + verificado
2. Timeline 1080×1920 con gaps Kdenlive
3. **Canvas text elements** con copy, color, posición y timing del `.kdenlive`
4. Branding overlays con `qtblend` rect → transform
5. Transforms aproximados de clips desde bin rects

```bash
cd apps/worker && pnpm exec tsx scripts/seed-maestros-day4.ts
```

## Out of scope

Importador genérico `.kdenlive`; fidelidad pixel-perfect de tipografía/motion; barra blanca del quote.
