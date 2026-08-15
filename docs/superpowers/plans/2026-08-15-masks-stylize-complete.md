# Máscaras multi-forma + stylize hatch/duotone + cierre producto

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Completar el editor Studio con máscaras personalizables (rect, elipse, roundRect, polígono con puntos editables), filtros de estilo tipo Alight (duotone + hatch) aplicados con honestidad Studio-only, y cerrar validación/docs del producto Automate.

**Architecture:** Extender el modelo `ClipMask` / `ClipFilterId` en `@video-studio/core` (Zod + helpers puros). El render sigue en canvas OpenVid (`clip-mask-draw`, `clip-fx-draw`, `draw-frame`) y Export Studio; el worker FFmpeg no cambia. UI Inspector + handles en preview para polígonos. Avisos `CLIENT_ONLY_VISUALS` cuando la timeline use máscaras/FX no aplicables al pack Automate.

**Tech Stack:** TypeScript, Zod, Canvas 2D, Zustand (`clip-fx-slice`), Next Inspector/Preview, Vitest/node:test, smokes existentes.

## Global Constraints

- FX / máscaras / stylize = **preview + Export Studio only**; worker Automate unchanged.
- UI must say when worker export will not apply the effect (`CLIENT_ONLY_VISUALS_WARNING_ES` / copy Inspector).
- No face tracking automático, no productizar B (prompt→video), no Stripe/Redis, no paridad FFmpeg de máscaras.
- Mantener compat: proyectos con `mask.kind: "rect"|"ellipse"` cargan sin migración rota.
- Spanish UI copy; code/docs/commits in English.
- TDD: tests en core + draw helpers antes de UI densa.
- Follow [`docs/roadmap/product-focus.md`](../roadmap/product-focus.md) golden rule.

---

## File map

| Path | Role |
| --- | --- |
| `packages/core/src/types.ts` | `ClipMask` kinds + `points` + `cornerRadius`; `ClipFilterId` + `hatch`/`duotone` |
| `packages/core/src/clip-mask.ts` | Bounds, normalize polygon, CSS clip-path where possible, `clipMaskNeedsCanvas` |
| `packages/core/src/clip-mask.test.ts` | Polygon/roundRect/legacy tests |
| `packages/core/src/schemas.ts` | Zod for mask + new filters |
| `packages/core/src/effect-catalog.ts` | Catalog entries hatch/duotone |
| `packages/core/src/clip-effects.ts` | Resolve overlays for hatch/duotone |
| `packages/core/src/client-only-visuals.ts` | Detect new mask kinds + stylize as client-only |
| `apps/web/src/lib/openvid/clip-mask-draw.ts` | Canvas path for all kinds |
| `apps/web/src/lib/openvid/clip-fx-draw.ts` | Hatch + duotone overlays |
| `apps/web/src/lib/openvid/draw-frame.ts` | Order: draw media → FX → mask (or FX inside mask — see Task 4) |
| `apps/web/src/stores/slices/clip-fx-slice.ts` | update mask points / kind presets |
| `apps/web/src/components/editor/InspectorPanel.tsx` | Shape chips, radius, polygon list, stylize params |
| `apps/web/src/components/editor/MaskHandlesOverlay.tsx` *(new)* | Drag vertices on preview |
| `apps/web/src/components/editor/PreviewPlayer.tsx` / `VideoCanvas.tsx` | Mount handles when clip selected + mask polygon/rect |
| `docs/editor/tools-catalog.md`, `docs/editor/ui-layout.md` | Document Live Studio-only |
| Smokes / `CLIENT_ONLY` copy | Product closure |

---

## Wave 1 — Mask model + canvas render

### Task 1: Extend `ClipMask` types and pure helpers (TDD)

**Files:** `packages/core/src/types.ts`, `clip-mask.ts`, `clip-mask.test.ts`, `schemas.ts`

- [ ] Write failing tests: legacy rect/ellipse still resolve; roundRect with cornerRadius; polygon ≥3 points closed; invalid polygon rejected by Zod; `boundingBoxFromMask` for KF compatibility.
- [ ] Extend type:

```ts
export type MaskPoint = { x: number; y: number }; // normalized 0–1

export type ClipMask = {
  kind: "rect" | "ellipse" | "roundRect" | "polygon";
  x: number; y: number; w: number; h: number; // bbox (always kept in sync)
  feather: number;
  invert: boolean;
  cornerRadius?: number; // roundRect only, 0–0.5 of min(w,h)
  points?: MaskPoint[];  // polygon only
};
```

- [ ] Helpers: `normalizeClipMask`, `syncMaskBBoxFromPoints`, `defaultPolygonInBBox(n)`, `clipMaskCssStyle` (polygon → `polygon(...)` when no feather/invert).
- [ ] `clipMaskNeedsCanvas`: true for feather/invert OR roundRect with radius OR always safe for polygon with feather.
- [ ] Run `pnpm --filter @video-studio/core test` — green.
- [ ] Commit: `feat(core): extend ClipMask with roundRect and polygon points`

### Task 2: Canvas mask draw for all shapes

**Files:** `apps/web/src/lib/openvid/clip-mask-draw.ts`, new `clip-mask-draw.test.ts` if canvas mockable; else pure path-builder in core tested in Task 1 and thin draw wrapper.

- [ ] Extract `buildMaskPath(ctx, mask, w, h)` covering rect, ellipse, roundRect (`roundRect` API or manual arcs), polygon (`moveTo`/`lineTo`/`closePath`).
- [ ] Keep feather blur + invert XOR behavior.
- [ ] Wire unchanged call site in `draw-frame.ts`.
- [ ] Manual check: rect/ellipse regression in preview.
- [ ] Commit: `feat(web): render roundRect and polygon clip masks on canvas`

### Task 3: Inspector + store for shapes (no handles yet)

**Files:** `clip-fx-slice.ts`, `InspectorPanel.tsx`

- [ ] Chips: Ninguna | Rectángulo | Elipse | Redondeado | Polígono.
- [ ] Presets on kind change: polygon → 4-point frame (horizontal band) or regular N-gon in bbox; roundRect → cornerRadius default 0.15.
- [ ] Sliders: bbox X/Y/W/H (all kinds); cornerRadius (roundRect); feather; invert.
- [ ] Polygon: list points + “Añadir punto” / “Quitar” (min 3); numeric X/Y per point.
- [ ] Warning line: solo preview / Export Studio.
- [ ] Commit: `feat(web): inspector UI for multi-shape clip masks`

### Task 4: Interactive mask handles on preview

**Files:** new `MaskHandlesOverlay.tsx`, `PreviewPlayer.tsx` / composition overlay

- [ ] When selected clip has mask: show bbox handles (resize) for rect/ellipse/roundRect.
- [ ] Polygon: vertex handles; double-click edge to insert point; Alt/option+click vertex to delete (if ≥3 remain).
- [ ] Drag updates store via `updateSelectedClipMask` / point mutators; sync bbox from points.
- [ ] Hit-testing in composition % space (reuse canvas-element geometry patterns if present).
- [ ] Commit: `feat(web): interactive mask vertex and bbox handles`

---

## Wave 2 — Stylize hatch + duotone (Alight-like)

### Task 5: Filter IDs + catalog + resolve (TDD)

**Files:** `types.ts` (`ClipFilterId`), `effect-catalog.ts`, `clip-effects.ts`, `clip-fx-defaults.ts`, tests

- [ ] Add `duotone` and `hatch` to `ClipFilterId`.
- [ ] Catalog: category `stylize`; params amount + for duotone two colors (hex) via effect params or fixed navy/cream presets with amount; hatch: amount, angle, line density.
- [ ] Mark as overlays (like grain/vignette) — not pure CSS filters.
- [ ] `client-only-visuals` detects them.
- [ ] Commit: `feat(core): add duotone and hatch stylize filter catalog`

### Task 6: Canvas stylize draw + mask-scoped look

**Files:** `clip-fx-draw.ts`, `draw-frame.ts`

- [ ] `applyDuotone(ctx, rect, overlay)`: luminance → lerp shadow/highlight colors (default navy `#0a1628` / cream `#f3efe6`).
- [ ] `applyHatch(ctx, rect, overlay)`: diagonal lines modulated by luminance (or post-duotone hatch).
- [ ] Pipeline for selected look matching the example: draw clip → **clip to mask** → apply duotone+hatch **inside** masked region only (destination-in then stylize on offscreen, or stylize full then remask). Prefer: offscreen draw → stylize full frame of clip → apply mask → composite. Outside mask stays unfiltered photo.
- [ ] Wire Export Studio path (same draw-frame).
- [ ] Commit: `feat(web): canvas duotone and hatch overlays scoped by mask`

### Task 7: Inspector stylize UX + preset “Marco grabado”

**Files:** `InspectorPanel.tsx`, effect stack UI

- [ ] Expose hatch/duotone in effect stack (Estilo).
- [ ] One-click preset: “Marco + grabado” → set polygon/rect horizontal band + duotone + hatch amounts tuned to demo look.
- [ ] Reiterate Studio-only warning.
- [ ] Commit: `feat(web): inspector stylize hatch/duotone and engraved-frame preset`

---

## Wave 3 — Product closure + docs

### Task 8: Honesty + docs

- [ ] Ensure AutomatePanel / Inspector share consistent Studio-vs-worker copy when `timelineUsesClientOnlyVisuals`.
- [ ] Update `docs/editor/tools-catalog.md` (mask shapes + hatch/duotone Live Studio).
- [ ] Update `docs/roadmap/product-focus.md` note: multi-shape masks + stylize are Studio polish (allowed).
- [ ] Commit: `docs: document Studio-only multi-shape masks and stylize`

### Task 9: Verification

- [ ] `pnpm --filter @video-studio/core test`
- [ ] `pnpm --filter @video-studio/web test` + typecheck
- [ ] Manual: rect/ellipse/roundRect/polygon + hatch/duotone + Export Studio MP4
- [ ] With Postgres up: `pnpm smoke:talking-head`, `pnpm smoke:long-clips`, `pnpm smoke:mcp` (or `SMOKE_MCP_SKIP=1` if no server)
- [ ] Confirm worker pack still ignores mask/stylize (expected)

---

## Out of scope (explicit)

- Face/hand tracking that auto-moves the frame
- Worker FFmpeg mask/stylize parity
- Animating every polygon vertex with keyframes (bbox KF only in v1)
- New Alight Motion template marketplace
- Prompt→video (B), Redis, Stripe

## Success criteria

1. User can pick rect, ellipse, roundRect, or free polygon with editable points.
2. Hatch + duotone can recreate the “engraved window” look **inside** the mask; outside stays normal.
3. Export Studio includes the look; Automate worker pack does not (UI says so).
4. Old projects with rect/ellipse masks still open.
5. Tests + typecheck green.

## Suggested implementation order

Wave 1 Tasks 1→4, then Wave 2 Tasks 5→7, then Wave 3 Tasks 8→9. Do not start Wave 2 UI until Task 2 draw path is solid.
