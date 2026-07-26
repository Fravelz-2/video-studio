# Text background style (padding + corners + fill)

**Date:** 2026-07-26  
**Status:** Approved  
**Approach:** A — style box on `TextCanvasElement`

## Goal

Allow canvas text overlays to have an optional background (solid or linear gradient), per-side padding, and per-corner border radius. Default remains transparent (no background). Preview and Studio export must match.

## Data model

Extend `TextCanvasElement` in `@video-studio/core` (`studio-extras.ts`):

```ts
type TextBackgroundKind = "none" | "solid" | "gradient";
type TextBackgroundFit = "hug" | "fill";

interface TextPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface TextCornerRadii {
  tl: number;
  tr: number;
  br: number;
  bl: number;
}

interface TextBackgroundSolid {
  kind: "solid";
  color: string; // #rrggbb
  opacity: number; // 0–1
}

interface TextBackgroundGradient {
  kind: "gradient";
  colorA: string;
  colorB: string;
  opacity: number; // applies to whole gradient
  angleDeg: number; // 0 = left→right, 90 = top→bottom
}

type TextBackground = TextBackgroundSolid | TextBackgroundGradient;

// on TextCanvasElement (all optional for backward compat):
background?: TextBackground; // omit or treat missing as none
padding?: TextPadding; // design px @ COMPOSITION_REF_HEIGHT; default 0
borderRadius?: TextCornerRadii; // design px; default 0
backgroundFit?: TextBackgroundFit; // default "hug"
```

Migration: existing projects without these fields render as today (transparent, no padding box chrome).

Defaults when enabling solid/gradient from UI:

- `padding`: `{ top: 8, right: 12, bottom: 8, left: 12 }`
- `borderRadius`: `{ tl: 8, tr: 8, br: 8, bl: 8 }`
- `backgroundFit`: `"hug"`
- solid: `color #000000`, `opacity 0.7`
- gradient: `colorA #000000`, `colorB #333333`, `opacity 0.85`, `angleDeg 90`

## Layout semantics

- **Element box:** still the existing `%` `x/y/width/height` of the canvas element (selection/resize handles unchanged).
- **`hug`:** background rect wraps glyph/content bounds + padding, clipped to the element box. Text layout stays top-start (current preview) / same alignment as today in export.
- **`fill`:** background rect equals the full element box; padding insets the text inside that box.
- Padding and radii scale with composition height via existing `scaleDesignPx` / `--comp-h` pattern (same as `fontSize`).

## Rendering

### Preview (`CanvasElementView`)

- Text node: outer wrapper = element box; inner box applies `padding`, `borderRadius` (CSS four values), and background.
- Solid: `backgroundColor` with alpha from `opacity`.
- Gradient: `linear-gradient(${angleDeg}deg, colorA, colorB)` with alpha on colors or wrapper opacity.
- `hug`: inner sized to content (`width: fit-content` / `height: fit-content`, max 100%).
- `fill`: inner `width/height: 100%`.

### Export (`draw-frame.ts` text branch)

- Measure text (reuse font resolution).
- Compute bg rect from fit mode + scaled padding.
- Draw rounded rect with four radii (`roundRect` path or equivalent).
- Fill solid or canvas linear gradient (map `angleDeg` to gradient line through rect center).
- Draw text on top (preserve current color/weight/family; improve multi-line parity with preview if already needed for wrap — v1: keep current single-line/centered export behavior unless preview already wraps; if preview wraps with `whitespace-pre-wrap`, export should wrap similarly within available width for parity).

Parity rule: same resolved pixel sizes from design units and frame height.

## UI (`InspectorPanel` when text selected)

Section **Fondo** below existing text controls:

1. Kind: Ninguno | Sólido | Degradado
2. If solid: color + opacity slider
3. If gradient: color A, color B, opacity, angle slider (0–360)
4. Fit: Ajustar al texto (`hug`) | Estirar al cuadro (`fill`)
5. Padding: four number inputs/sliders (Arriba / Derecha / Abajo / Izquierda)
6. Radios: four inputs (TL / TR / BR / BL)

No new modules; stays in Inspector. Creating text from `ElementsPanel` leaves background unset (`none`).

## Out of scope v1

- Radial / multi-stop gradients (>2 colors)
- Animating background colors via keyframes
- Photo Still Studio text overlays (separate type)
- Stroke / border around the background box
- Shared style library / presets

## Files

- `packages/core/src/studio-extras.ts` — types + defaults helpers if useful
- `apps/web/src/components/editor/CanvasElementView.tsx` — preview
- `apps/web/src/lib/openvid/draw-frame.ts` — export/composite
- `apps/web/src/components/editor/InspectorPanel.tsx` — controls
- Tests: unit for bg rect math / radius path if extracted; smoke that missing fields still draw text
