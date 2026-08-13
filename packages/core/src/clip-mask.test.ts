import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveClipVisualAt } from "./resolve-animation.ts";
import { DEFAULT_CLIP_MASK, DEFAULT_TRANSFORM, type Clip } from "./types.ts";
import { createKeyframe } from "./keyframes.ts";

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
