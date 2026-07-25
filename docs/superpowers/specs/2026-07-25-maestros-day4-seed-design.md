# Maestros del fútbol — day4 en Video Studio

**Date:** 2026-07-25  
**Goal:** Proyecto editable en la web (no clon pixel-perfect de Kdenlive).

## Approach

One-shot seed script (`apps/worker/scripts/seed-maestros-day4.ts`): ingesta assets locales → `Project` 1080×1920 con timeline + overlays + marcadores → abrir en `/edit/{id}`.

```bash
cd apps/worker && pnpm exec tsx scripts/seed-maestros-day4.ts
```

## Timeline

| Segmento | Start | Duración | Copy (marcador) |
| --- | --- | --- | --- |
| Asencio | 0 | ~11.47s | La entrada de Asencio |
| gap | — | 1.333s | |
| Porteros / Mpasi | ~12.8 | ~16.53s | Quote Mpasi |
| gap | — | 1.733s | |
| Tshabalala | ~31.07 | ~22.27s | Mundial Sudáfrica + CTA |

Overlays: `logo.png`, `verificado.png` (imagen, transform editable).

## Out of scope

Importador `.kdenlive` genérico; text overlays nativos; fidelidad tipográfica Kdenlive.
