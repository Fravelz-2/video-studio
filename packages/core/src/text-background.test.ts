import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeTextBackgroundRect,
  hexWithOpacity,
  linearGradientEndpoints,
  resolveTextPadding,
  scaledTextPadding,
} from "./text-background.ts";
import { COMPOSITION_REF_HEIGHT as REF } from "./responsive-layout.ts";

describe("text-background", () => {
  it("hexWithOpacity expands #rgb and clamps alpha", () => {
    assert.equal(hexWithOpacity("#abc", 0.5), "rgba(170,187,204,0.5)");
    assert.equal(hexWithOpacity("#000000", 2), "rgba(0,0,0,1)");
    assert.equal(hexWithOpacity("#ff0000", -1), "rgba(255,0,0,0)");
  });

  it("fill uses full element box", () => {
    const r = computeTextBackgroundRect({
      boxW: 400,
      boxH: 100,
      contentW: 50,
      contentH: 20,
      padding: { top: 8, right: 12, bottom: 8, left: 12 },
      fit: "fill",
      frameHeightPx: REF,
    });
    assert.deepEqual(r, { x: 0, y: 0, w: 400, h: 100 });
  });

  it("hug wraps content + padding and clamps to box", () => {
    const r = computeTextBackgroundRect({
      boxW: 400,
      boxH: 100,
      contentW: 80,
      contentH: 24,
      padding: { top: 8, right: 12, bottom: 8, left: 12 },
      fit: "hug",
      frameHeightPx: REF,
    });
    assert.deepEqual(r, { x: 0, y: 0, w: 104, h: 40 });

    const clamped = computeTextBackgroundRect({
      boxW: 50,
      boxH: 20,
      contentW: 80,
      contentH: 24,
      padding: { top: 8, right: 12, bottom: 8, left: 12 },
      fit: "hug",
      frameHeightPx: REF,
    });
    assert.deepEqual(clamped, { x: 0, y: 0, w: 50, h: 20 });
  });

  it("scales padding with frame height", () => {
    const p = scaledTextPadding(
      { top: 8, right: 12, bottom: 8, left: 12 },
      540,
    );
    assert.deepEqual(p, { top: 4, right: 6, bottom: 4, left: 6 });
  });

  it("resolveTextPadding zeros missing", () => {
    assert.deepEqual(resolveTextPadding(undefined), {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    });
  });

  it("linearGradientEndpoints points along angle", () => {
    const e = linearGradientEndpoints(0, 0, 100, 0, 0);
    assert.ok(Math.abs(e.x0 - 25) < 1e-6 || Math.abs(e.x1 - e.x0) > 0);
    assert.ok(e.x1 > e.x0);
    assert.ok(Math.abs(e.y0 - e.y1) < 1e-6);
  });
});
