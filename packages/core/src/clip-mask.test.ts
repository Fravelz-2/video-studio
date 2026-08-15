import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bboxFromPoints,
  clipMaskCssStyle,
  clipMaskNeedsCanvas,
  defaultPolygonInBBox,
  normalizeClipMask,
  syncMaskBBoxFromPoints,
} from "./clip-mask.ts";
import { resolveClipVisualAt } from "./resolve-animation.ts";
import { DEFAULT_CLIP_MASK, DEFAULT_TRANSFORM, type Clip } from "./types.ts";
import { createKeyframe } from "./keyframes.ts";
import { clipMaskSchema } from "./schemas.ts";

function baseClip(partial: Partial<Clip> = {}): Clip {
  return {
    id: "c1",
    assetId: "a1",
    start: 0,
    duration: 4,
    in: 0,
    out: 4,
    transform: { ...DEFAULT_TRANSFORM },
    effects: [],
    ...partial,
  };
}

describe("clip mask", () => {
  it("resolves static rect mask", () => {
    const clip = baseClip({
      mask: { ...DEFAULT_CLIP_MASK, kind: "rect", invert: true },
    });
    const r = resolveClipVisualAt(clip, 1);
    assert.equal(r.mask?.kind, "rect");
    assert.equal(r.mask?.invert, true);
    assert.equal(r.mask?.x, DEFAULT_CLIP_MASK.x);
  });

  it("samples mask keyframes", () => {
    const clip = baseClip({
      mask: { ...DEFAULT_CLIP_MASK, w: 0.5, feather: 0 },
      animation: [
        {
          property: "maskW",
          keyframes: [createKeyframe(0, 0.5, "linear"), createKeyframe(4, 1, "linear")],
        },
        {
          property: "maskFeather",
          keyframes: [createKeyframe(0, 0, "linear"), createKeyframe(4, 0.4, "linear")],
        },
      ],
    });
    const mid = resolveClipVisualAt(clip, 2);
    assert.ok(Math.abs((mid.mask?.w ?? 0) - 0.75) < 1e-6);
    assert.ok(Math.abs((mid.mask?.feather ?? 0) - 0.2) < 1e-6);
  });

  it("ellipse invert keeps kind", () => {
    const clip = baseClip({
      mask: {
        kind: "ellipse",
        x: 0.2,
        y: 0.2,
        w: 0.6,
        h: 0.6,
        feather: 0.1,
        invert: false,
      },
    });
    const r = resolveClipVisualAt(clip, 0);
    assert.equal(r.mask?.kind, "ellipse");
    assert.equal(r.mask?.feather, 0.1);
  });
});

describe("normalizeClipMask", () => {
  it("keeps legacy rect/ellipse", () => {
    const rect = normalizeClipMask({ ...DEFAULT_CLIP_MASK, kind: "rect" });
    assert.equal(rect.kind, "rect");
    assert.equal(rect.points, undefined);
    const ell = normalizeClipMask({
      kind: "ellipse",
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      feather: 0,
      invert: false,
    });
    assert.equal(ell.kind, "ellipse");
  });

  it("clamps roundRect cornerRadius", () => {
    const m = normalizeClipMask({
      kind: "roundRect",
      x: 0.1,
      y: 0.1,
      w: 0.8,
      h: 0.8,
      feather: 0,
      invert: false,
      cornerRadius: 2,
    });
    assert.equal(m.kind, "roundRect");
    assert.ok((m.cornerRadius ?? 0) <= 0.5);
  });

  it("polygon syncs bbox and keeps at least 3 points", () => {
    const m = normalizeClipMask({
      kind: "polygon",
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      feather: 0,
      invert: false,
      points: [
        { x: 0.2, y: 0.3 },
        { x: 0.8, y: 0.3 },
        { x: 0.5, y: 0.7 },
      ],
    });
    assert.equal(m.kind, "polygon");
    assert.equal(m.points?.length, 3);
    assert.ok(Math.abs(m.x - 0.2) < 1e-9);
    assert.ok(Math.abs(m.y - 0.3) < 1e-9);
    assert.ok(Math.abs(m.w - 0.6) < 1e-9);
    assert.ok(Math.abs(m.h - 0.4) < 1e-9);
  });

  it("polygon without points uses default in bbox", () => {
    const m = normalizeClipMask({
      kind: "polygon",
      x: 0.1,
      y: 0.2,
      w: 0.5,
      h: 0.4,
      feather: 0,
      invert: false,
    });
    assert.ok((m.points?.length ?? 0) >= 3);
  });
});

describe("defaultPolygonInBBox / bboxFromPoints", () => {
  it("builds n-gon inside bbox", () => {
    const pts = defaultPolygonInBBox(0.1, 0.1, 0.8, 0.8, 4);
    assert.equal(pts.length, 4);
    const box = bboxFromPoints(pts);
    assert.ok(box.w > 0 && box.h > 0);
  });

  it("syncMaskBBoxFromPoints updates x/y/w/h", () => {
    const next = syncMaskBBoxFromPoints({
      kind: "polygon",
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      feather: 0,
      invert: false,
      points: [
        { x: 0.25, y: 0.4 },
        { x: 0.75, y: 0.4 },
        { x: 0.75, y: 0.6 },
        { x: 0.25, y: 0.6 },
      ],
    });
    assert.ok(Math.abs(next.x - 0.25) < 1e-9);
    assert.ok(Math.abs(next.w - 0.5) < 1e-9);
  });
});

describe("clipMaskNeedsCanvas / css", () => {
  it("roundRect with radius needs canvas", () => {
    assert.equal(
      clipMaskNeedsCanvas({
        kind: "roundRect",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        feather: 0,
        invert: false,
        cornerRadius: 0.2,
      }),
      true,
    );
  });

  it("simple polygon without feather uses css polygon", () => {
    const style = clipMaskCssStyle({
      kind: "polygon",
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      feather: 0,
      invert: false,
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0.5, y: 1 },
      ],
    });
    assert.ok(style.clipPath?.startsWith("polygon("));
  });
});

describe("clipMaskSchema", () => {
  it("accepts roundRect and polygon", () => {
    assert.equal(
      clipMaskSchema.safeParse({
        kind: "roundRect",
        x: 0.1,
        y: 0.1,
        w: 0.8,
        h: 0.8,
        feather: 0,
        invert: false,
        cornerRadius: 0.15,
      }).success,
      true,
    );
    assert.equal(
      clipMaskSchema.safeParse({
        kind: "polygon",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        feather: 0,
        invert: false,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 0.5, y: 1 },
        ],
      }).success,
      true,
    );
  });

  it("rejects polygon with fewer than 3 points", () => {
    assert.equal(
      clipMaskSchema.safeParse({
        kind: "polygon",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        feather: 0,
        invert: false,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
      }).success,
      false,
    );
  });
});
