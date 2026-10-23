# Text Background Style Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Optional solid/gradient background on canvas text with per-side padding, per-corner radii, and hug/fill fit — preview and export parity.

**Architecture:** Extend `TextCanvasElement` with optional style fields; pure helpers in `@video-studio/core` for padding/radii defaults, color+alpha, and bg rect geometry; DOM preview in `CanvasElementView`; canvas 2D in `draw-frame`; Inspector section for controls.

**Tech Stack:** TypeScript, React, Canvas 2D, Vitest (`packages/core`)

## Global Constraints

- Backward compatible: missing fields = transparent text as today
- Design px scale via `scaleDesignPx` / `COMPOSITION_REF_HEIGHT` (1080)
- Gradient: linear, 2 colors, angleDeg, single opacity
- Out of scope: photo overlays, keyframed bg, radial/multi-stop, stroke

---

### Task 1: Core types + geometry helpers

**Files:**
- Modify: `packages/core/src/studio-extras.ts`
- Create: `packages/core/src/text-background.ts`
- Create: `packages/core/src/text-background.test.ts`

**Interfaces:**
- Produces: `TextPadding`, `TextCornerRadii`, `TextBackground`, `TextBackgroundFit`, `DEFAULT_TEXT_*`, `resolveTextPadding`, `resolveTextCornerRadii`, `hexWithOpacity`, `computeTextBackgroundRect`, `linearGradientEndpoints`

- [ ] **Step 1:** Add types to `TextCanvasElement`; implement helpers; write tests for hug/fill rects and hexWithOpacity; run vitest; commit.

### Task 2: Preview + export rendering

**Files:**
- Modify: `apps/web/src/components/editor/CanvasElementView.tsx`
- Modify: `apps/web/src/lib/openvid/draw-frame.ts`

- [ ] **Step 1:** Apply CSS bg/padding/radii/fit in preview; draw rounded bg + fill in `draw-frame` text branch; commit.

### Task 3: Inspector UI

**Files:**
- Modify: `apps/web/src/components/editor/InspectorPanel.tsx`

- [ ] **Step 1:** Fondo section (kind, colors, opacity, angle, fit, padding×4, radii×4); commit.
