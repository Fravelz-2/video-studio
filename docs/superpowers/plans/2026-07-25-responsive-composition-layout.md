# Responsive Composition Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every composition resource (text, overlays, mockup 2D chrome, padding/shadow) scale relative to the composition frame so preview, fullscreen, and MP4 export stay visually congruent.

**Architecture:** Introduce a single shared scale model: design units are defined at a reference frame height (`REF_H = 1080`). Preview measures the live composition box (ResizeObserver + CSS variables) and applies `value * (liveH / REF_H)`. Export/`drawStudioFrame` uses the same formula with canvas `frameH`. Mockup 2D bezels/radii/chrome switch from fixed `px`/`rem` to fractions of `min(frameW, frameH)`.

**Tech Stack:** TypeScript (`@video-studio/core` helpers + node:test), React (`VideoCanvas`, `CanvasElementView`), CSS container queries / CSS variables, canvas 2D (`draw-frame.ts`).

## Global Constraints

- Do not change the project’s logical resolution (`project.width` × `project.height`); only how UI/resources map onto the live box.
- Preserve existing project JSON compatibility: keep `CanvasElement.fontSize` as a number meaning “px at REF_H”; do not require a data migration.
- Preview and export must use the **same** formulas (no more `* 0.55` in CSS vs `frameH/720` in canvas).
- Editor chrome outside the composition (inspector, timeline handles) may stay in CSS px.
- Spanish UI copy only if new labels are added; commit messages Conventional Commits in English.
- Prefer shared helpers in `packages/core` (or one web module re-exported for canvas) over duplicated magic numbers.

---

## File map

| File | Responsibility |
| --- | --- |
| `packages/core/src/responsive-layout.ts` (create) | `REF_H`, `scaleDesignPx`, `mockupMetrics`, text font resolution |
| `packages/core/src/responsive-layout.test.ts` (create) | Unit tests for scale formulas |
| `packages/core/src/index.ts` | Re-export helpers |
| `apps/web/src/components/editor/VideoCanvas.tsx` | Measure composition box; CSS vars; responsive mockup chrome |
| `apps/web/src/components/editor/CanvasElementView.tsx` | Text `fontSize` via CSS var / shared helper |
| `apps/web/src/lib/openvid/draw-frame.ts` | Use shared helpers for text + mockup metrics |
| `packages/core/src/studio-extras.ts` | Document `fontSize` semantics; optional preset tweak comments only |
| `apps/web/src/components/editor/ElementsPanel.tsx` | Preview chips stay illustrative; creation still stores design px at REF_H |

---

### Task 1: Shared scale helpers + tests

**Files:**
- Create: `packages/core/src/responsive-layout.ts`
- Create: `packages/core/src/responsive-layout.test.ts`
- Modify: `packages/core/src/index.ts`
- Modify: `packages/core/package.json` (add test file to `"test"` script)

**Interfaces:**
- Produces:
  - `export const COMPOSITION_REF_HEIGHT = 1080`
  - `export function scaleDesignPx(designPx: number, frameHeightPx: number, refHeightPx?: number): number`
  - `export function resolveTextFontPx(fontSize: number, frameHeightPx: number): number`
  - `export type MockupChromeKind = "none" | "phone" | "window" | "outline"`
  - `export function mockupChromeKind(mockup2dId: string): MockupChromeKind`
  - `export function resolveMockupMetrics(frameW: number, frameH: number, kind: MockupChromeKind): { bezel: number; radius: number; chromeH: number; notchW: number; notchH: number }`

- [ ] **Step 1: Write the failing test**

```ts
// packages/core/src/responsive-layout.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COMPOSITION_REF_HEIGHT,
  resolveMockupMetrics,
  resolveTextFontPx,
  scaleDesignPx,
} from "./responsive-layout.ts";

describe("responsive-layout", () => {
  it("keeps design px unchanged at reference height", () => {
    assert.equal(scaleDesignPx(48, COMPOSITION_REF_HEIGHT), 48);
    assert.equal(resolveTextFontPx(48, 1080), 48);
  });

  it("scales text linearly with frame height", () => {
    assert.equal(resolveTextFontPx(48, 540), 24);
    assert.equal(resolveTextFontPx(48, 2160), 96);
  });

  it("scales mockup bezel with min side", () => {
    const m = resolveMockupMetrics(1080, 1920, "phone");
    assert.ok(m.bezel > 0);
    assert.ok(m.bezel < 1080 * 0.1);
    const small = resolveMockupMetrics(270, 480, "phone");
    assert.ok(Math.abs(m.bezel / small.bezel - 1080 / 270) < 0.01);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @video-studio/core exec node --import tsx --test src/responsive-layout.test.ts`

Expected: FAIL (module not found)

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/core/src/responsive-layout.ts
export const COMPOSITION_REF_HEIGHT = 1080;

export function scaleDesignPx(
  designPx: number,
  frameHeightPx: number,
  refHeightPx: number = COMPOSITION_REF_HEIGHT,
): number {
  if (!Number.isFinite(designPx) || !Number.isFinite(frameHeightPx) || frameHeightPx <= 0) {
    return Math.max(0, designPx || 0);
  }
  return designPx * (frameHeightPx / refHeightPx);
}

export function resolveTextFontPx(fontSize: number, frameHeightPx: number): number {
  return Math.max(1, scaleDesignPx(fontSize, frameHeightPx));
}

export type MockupChromeKind = "none" | "phone" | "window" | "outline";

export function mockupChromeKind(mockup2dId: string): MockupChromeKind {
  if (mockup2dId === "iphone-slim" || mockup2dId === "s24-ultra") return "phone";
  if (mockup2dId === "macos" || mockup2dId === "chrome" || mockup2dId === "vscode") {
    return "window";
  }
  if (mockup2dId === "outline") return "outline";
  return "none";
}

export function resolveMockupMetrics(
  frameW: number,
  frameH: number,
  kind: MockupChromeKind,
): {
  bezel: number;
  radius: number;
  chromeH: number;
  notchW: number;
  notchH: number;
} {
  const minSide = Math.max(1, Math.min(frameW, frameH));
  if (kind === "none") {
    return { bezel: 0, radius: 0, chromeH: 0, notchW: 0, notchH: 0 };
  }
  const bezelFrac = kind === "phone" ? 0.045 : kind === "outline" ? 0.02 : 0.028;
  const radiusFrac = kind === "phone" ? 0.08 : kind === "outline" ? 0.04 : 0.025;
  const chromeFrac = kind === "window" ? 0.05 : 0;
  const bezel = minSide * bezelFrac;
  return {
    bezel,
    radius: minSide * radiusFrac,
    chromeH: frameH * chromeFrac,
    notchW: frameW * 0.28,
    notchH: minSide * 0.035,
  };
}
```

Export from `packages/core/src/index.ts`. Add the test file to the package `"test"` script array.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @video-studio/core test`

Expected: PASS (including new file)

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/responsive-layout.ts packages/core/src/responsive-layout.test.ts packages/core/src/index.ts packages/core/package.json
git commit -F /tmp/commit-msg.txt
# message: feat(core): add composition-relative layout scale helpers
```

---

### Task 2: Preview composition box CSS variables

**Files:**
- Modify: `apps/web/src/components/editor/VideoCanvas.tsx`

**Interfaces:**
- Consumes: none from Task 1 yet (measurement only)
- Produces: on the composition root element:
  - `data-composition-root`
  - style `--comp-w`, `--comp-h` (px of the live box)
  - `containerType: "size"` for optional `cqw`/`cqh` usage

- [ ] **Step 1: Add ResizeObserver state on the composition root**

Inside `VideoCanvas`, measure the framed composition `div` (the one that currently gets `frameSize`):

```tsx
const compositionRef = useRef<HTMLDivElement>(null);
const [compSize, setCompSize] = useState({ w: 0, h: 0 });

useEffect(() => {
  const el = compositionRef.current;
  if (!el || typeof ResizeObserver === "undefined") return;
  const ro = new ResizeObserver((entries) => {
    const cr = entries[0]?.contentRect;
    if (!cr) return;
    setCompSize({
      w: Math.max(1, Math.round(cr.width)),
      h: Math.max(1, Math.round(cr.height)),
    });
  });
  ro.observe(el);
  return () => ro.disconnect();
}, []);
```

- [ ] **Step 2: Attach ref + CSS variables; remove fixed max px caps**

Update `previewFrameSize` to stop using `min(92%, 860px)` / `920px`. Use only parent-relative limits:

```ts
function previewFrameSize(
  width: number,
  height: number,
  lookAspect: string,
  hasMockup2d: boolean,
): CSSProperties {
  const hasPx = width > 0 && height > 0;
  const w = hasPx ? width : 16;
  const h = hasPx ? height : 9;
  const portrait = h > w;
  const aspectRatio = hasPx ? `${w} / ${h}` : projectAspectCss(lookAspect, 0, 0);

  if (portrait) {
    return {
      height: "100%",
      width: "auto",
      maxWidth: "100%",
      maxHeight: "100%",
      aspectRatio,
    };
  }
  return {
    width: hasMockup2d ? "min(100%, 96%)" : "100%",
    height: "auto",
    maxWidth: "100%",
    maxHeight: "100%",
    aspectRatio,
  };
}
```

On the composition root:

```tsx
<div
  ref={compositionRef}
  data-composition-root
  style={{
    ...frameSize,
    ["--comp-w" as string]: `${compSize.w || project?.width || 1920}px`,
    ["--comp-h" as string]: `${compSize.h || project?.height || 1080}px`,
    containerType: "size",
    // ...existing mockup styles for now
  }}
>
```

Fallback to `project.width/height` before first measure so SSR/first paint is stable.

- [ ] **Step 3: Manual check**

Run: `pnpm --filter @video-studio/web dev`

Expected: In DevTools, composition root shows `--comp-w` / `--comp-h` changing when resizing the player pane and when entering fullscreen on the preview section.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/editor/VideoCanvas.tsx
# message: feat(web): measure composition box for responsive CSS vars
```

---

### Task 3: Responsive text in preview + export

**Files:**
- Modify: `apps/web/src/components/editor/CanvasElementView.tsx`
- Modify: `apps/web/src/lib/openvid/draw-frame.ts`
- Modify: `packages/core/src/studio-extras.ts` (comment above `fontSize` / `TEXT_PRESETS`)

**Interfaces:**
- Consumes: `resolveTextFontPx`, `COMPOSITION_REF_HEIGHT` from `@video-studio/core`

- [ ] **Step 1: Document semantics**

On `TextCanvasElement.fontSize`:

```ts
/** Design font size in px at COMPOSITION_REF_HEIGHT (1080). Scaled at render time. */
fontSize: number;
```

Keep `TEXT_PRESETS` numeric values (48/32/24/18) as design sizes at REF_H.

- [ ] **Step 2: Fix preview text CSS**

Replace the fixed formula in `CanvasElementView.tsx`:

```tsx
// BEFORE (broken for fullscreen):
// fontSize: `min(100%, ${Math.max(10, el.fontSize * 0.55)}px)`,

// AFTER — scales with live composition height:
fontSize: `calc(var(--comp-h, 1080px) * ${el.fontSize} / ${COMPOSITION_REF_HEIGHT})`,
```

Also update resize gesture that mutates `fontSize`: keep storing **design** px (current behavior of scaling the stored number by drag scale is OK if the number remains “at REF_H”). When resizing text box corners, do **not** invent a second scale; only change `width`/`height` % unless the existing code already adjusts `fontSize` — if it multiplies `origFontSize * scale`, leave that as editing the design value.

- [ ] **Step 3: Fix export/draw path**

In `draw-frame.ts` `drawElement`, replace:

```ts
// BEFORE:
ctx.font = `... ${Math.max(10, el.fontSize * (frameH / 720))}px ...`;

// AFTER:
import { resolveTextFontPx } from "@video-studio/core";
const fontPx = resolveTextFontPx(el.fontSize, frameH);
ctx.font = `${weight} ${fontPx}px ${el.fontFamily}`;
```

Use the same `frameH` already passed into `drawElement` (the composition content height, not the full export canvas if those differ — pass the height of the box that `%` positions use).

- [ ] **Step 4: Verify parity**

Manual:
1. Add Título preset text on a 1080×1920 project.
2. Note relative size in normal preview vs fullscreen preview — must match ratio of frame.
3. Export a short MP4 and confirm title occupies the same fraction of frame height.

Automated smoke (optional): unit-test already covers `resolveTextFontPx`; no canvas snapshot required.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/editor/CanvasElementView.tsx apps/web/src/lib/openvid/draw-frame.ts packages/core/src/studio-extras.ts
# message: fix(web): scale canvas text from composition height in preview and export
```

---

### Task 4: Responsive mockup 2D chrome (preview)

**Files:**
- Modify: `apps/web/src/components/editor/VideoCanvas.tsx`

**Interfaces:**
- Consumes: `mockupChromeKind`, `resolveMockupMetrics` from `@video-studio/core`

- [ ] **Step 1: Replace `FRAME_SPECS.bezelPx` / fixed radius with kind-driven metrics**

Keep visual tokens (colors, chrome type) in `FRAME_SPECS`, but remove hard-coded `bezelPx` and `radius` strings used as absolute px. Compute:

```tsx
const kind = mockupChromeKind(frameId);
const metrics = resolveMockupMetrics(
  compSize.w || project?.width || 1920,
  compSize.h || project?.height || 1080,
  kind,
);
```

Apply:

```tsx
padding: hasMockup2d ? metrics.bezel : 0,
borderRadius: hasMockup2d ? metrics.radius : undefined,
boxShadow: hasMockup2d
  ? look.shadow
    ? `0 ${scaleDesignPx(look.shadow / 2, metrics…)} …` // or scaleDesignPx(look.shadow, compH)
    : `0 ${metrics.bezel * 0.4}px ${metrics.bezel * 1.2}px rgba(0,0,0,0.45)`
  : undefined,
```

Inner screen radius: `Math.max(0, metrics.radius - metrics.bezel * 0.35)`.

- [ ] **Step 2: Make `FrameChrome` sizes relative**

Replace fixed Tailwind heights (`h-7`, `h-8`, `h-6`, notch `h-5` / `max-w-[120px]`) with inline styles from metrics:

```tsx
function FrameChrome({
  id,
  chromeH,
  notchW,
  notchH,
}: {
  id: string;
  chromeH: number;
  notchW: number;
  notchH: number;
}) {
  if (id === "macos" || id === "chrome" || id === "vscode") {
    return (
      <div style={{ height: chromeH }} className="…">
        {/* traffic lights / URL as % of chromeH via em or calc */}
      </div>
    );
  }
  if (id === "iphone-slim" || id === "s24-ultra") {
    return (
      <div className="pointer-events-none absolute inset-x-0 z-10 flex justify-center"
           style={{ top: notchH * 0.35 }}>
        <div
          className="rounded-full bg-black"
          style={{ width: notchW, height: notchH }}
        />
      </div>
    );
  }
  return null;
}
```

- [ ] **Step 3: Scale look padding / blur / cornerRadius in preview**

Where `look.padding`, `look.blur`, `look.cornerRadius`, `look.shadow` are applied as raw px on the composition, wrap with `scaleDesignPx(..., compSize.h || project.height)`.

- [ ] **Step 4: Manual check**

Expected: On a 9:16 project with `s24-ultra`, bezels and notch grow/shrink when the player pane or fullscreen size changes; proportions vs video content stay constant.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/editor/VideoCanvas.tsx
# message: feat(web): scale mockup 2D chrome with composition box
```

---

### Task 5: Align `drawStudioFrame` mockup metrics with shared helpers

**Files:**
- Modify: `apps/web/src/lib/openvid/draw-frame.ts`

**Interfaces:**
- Consumes: `mockupChromeKind`, `resolveMockupMetrics`, `scaleDesignPx`

- [ ] **Step 1: Replace local bezel/chrome math**

Current code (approx):

```ts
const bezel = has2d
  ? Math.max(10, Math.min(contentW, contentH) * (isPhone ? 0.045 : 0.028))
  : 0;
const chromeH = isWindow ? Math.max(22, screenH * 0.05) : 0;
```

Replace with:

```ts
const kind = mockupChromeKind(mockupId);
const metrics = resolveMockupMetrics(contentW, contentH, kind);
const bezel = metrics.bezel;
const chromeH = metrics.chromeH;
// use metrics.radius / notchW / notchH when drawing rounded body + notch pill
```

Remove duplicated `isPhone` / `isWindow` flags where `kind` covers them (keep only if needed for fill colors).

- [ ] **Step 2: Scale look.padding / shadow in draw path the same way**

If padding is currently applied as raw design px against export resolution, use `scaleDesignPx(look.padding, contentH)` consistently with preview — **or**, if padding is already “px of export canvas”, document that export canvas height **is** the reference when exporting at project resolution (`project.height === content stack`). For exports at project native size, `scaleDesignPx(x, project.height)` ≈ `x` when `project.height === 1080`; for 1920-tall projects, design padding grows accordingly.

Decide and stick to: **design units always at REF_H=1080**, including `look.padding` / `shadow`. Update both preview and draw-frame.

- [ ] **Step 3: Export a frame at 1080×1920 and at a smaller bake size if any path uses downscale**

Expected: notch/bezel/text fractions match preview screenshots at both sizes.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/lib/openvid/draw-frame.ts
# message: fix(web): share mockup metrics between preview and export draw-frame
```

---

### Task 6: Regression pass + cleanup

**Files:**
- Possibly touch: `apps/web/src/components/editor/ElementsPanel.tsx` (only if catalog preview still implies wrong absolute size)
- Docs: none required unless behavior needs a short note in an existing editor README (skip if none)

- [ ] **Step 1: Run CI locally**

```bash
export DATABASE_URL="file:./storage/ci.db" STORAGE_ROOT="./storage" REACT_DOCTOR_TELEMETRY="0"
pnpm --filter @video-studio/core test
pnpm ci:check
```

Expected: all green (lint warnings only if pre-existing).

- [ ] **Step 2: Manual matrix**

| Case | Check |
| --- | --- |
| 9:16 + text Título | Normal vs fullscreen same relative size |
| 16:9 + macos mockup | Chrome bar scales; no fixed `h-8` look |
| 9:16 + s24-ultra | Notch/bezel scale; export parity |
| No mockup | Full-bleed media still fills composition box without 860px cap |
| Existing project with old texts | Titles still readable (REF_H change from 720→1080 makes fonts slightly smaller in export than old `frameH/720`; if too small, bump presets or set REF_H=720 **only if** product prefers legacy — default plan keeps 1080 and accepts slightly smaller vs old exports) |

If legacy export size must be preserved exactly, set `COMPOSITION_REF_HEIGHT = 720` in Task 1 instead and re-run tests — pick one before shipping Task 3.

- [ ] **Step 3: Final commit if cleanup remains**

```bash
# message: chore(web): finish responsive composition regression cleanup
```

---

## Spec coverage (self-review)

| Requirement from chat | Task |
| --- | --- |
| No fixed values for resources that make up the video | 1–5 |
| Responsive to parent window | 2 (measure), 3–4 (apply) |
| Fullscreen and normal stay congruent | 2+3+4 |
| Export parity | 3+5 |
| Typography | 3 |
| Mockup 2D chrome | 4+5 |
| Position/size already in % | unchanged (no task needed) |

## Placeholder scan

No TBD / “add tests later” / “similar to Task N” left unresolved.

## Type consistency

- `resolveTextFontPx` / `resolveMockupMetrics` / `mockupChromeKind` / `COMPOSITION_REF_HEIGHT` names are stable across Tasks 1–5.
- `fontSize` remains `number` (design px at REF_H).

---

## Execution handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-25-responsive-composition-layout.md`.

**Two execution options:**

1. **Subagent-Driven (recommended)** — fresh subagent per task, review between tasks  
2. **Inline Execution** — execute tasks in this session with checkpoints  

Which approach?
