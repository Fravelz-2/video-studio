import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adjustCrop,
  fitCoverCrop,
  gradeFilterCss,
  outputSizeForPreset,
} from "./photo-presets";

describe("outputSizeForPreset", () => {
  it("returns fixed YouTube / Shorts / square sizes", () => {
    assert.deepEqual(outputSizeForPreset("youtube_thumb"), {
      width: 1280,
      height: 720,
    });
    assert.deepEqual(outputSizeForPreset("shorts"), {
      width: 1080,
      height: 1920,
    });
    assert.deepEqual(outputSizeForPreset("square"), {
      width: 1080,
      height: 1080,
    });
  });

  it("uses project size for project preset", () => {
    assert.deepEqual(
      outputSizeForPreset("project", { width: 1080, height: 1920 }),
      { width: 1080, height: 1920 },
    );
  });

  it("uses custom size", () => {
    assert.deepEqual(
      outputSizeForPreset("custom", null, { width: 800, height: 600 }),
      { width: 800, height: 600 },
    );
  });
});

describe("fitCoverCrop", () => {
  it("crops sides for landscape source into portrait target", () => {
    const crop = fitCoverCrop(1920, 1080, 9 / 16);
    assert.ok(crop.w < 1);
    assert.equal(crop.h, 1);
    assert.ok(Math.abs(crop.x - (1 - crop.w) / 2) < 1e-9);
  });

  it("crops top/bottom for portrait source into landscape target", () => {
    const crop = fitCoverCrop(1080, 1920, 16 / 9);
    assert.equal(crop.w, 1);
    assert.ok(crop.h < 1);
  });

  it("fills source when aspects match", () => {
    const crop = fitCoverCrop(1280, 720, 16 / 9);
    assert.ok(Math.abs(crop.w - 1) < 1e-9);
    assert.ok(Math.abs(crop.h - 1) < 1e-9);
  });
});

describe("adjustCrop", () => {
  it("zooms in and clamps inside source", () => {
    const base = fitCoverCrop(1920, 1080, 16 / 9);
    const zoomed = adjustCrop(base, 2, 0, 0);
    assert.ok(zoomed.w < base.w + 1e-9);
    assert.ok(zoomed.x >= 0);
    assert.ok(zoomed.x + zoomed.w <= 1 + 1e-9);
  });

  it("pans within slack", () => {
    const base = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
    const left = adjustCrop(base, 1, -1, 0);
    const right = adjustCrop(base, 1, 1, 0);
    assert.ok(left.x <= right.x);
  });
});

describe("gradeFilterCss", () => {
  it("builds a CSS filter", () => {
    const css = gradeFilterCss({
      brightness: 10,
      contrast: -5,
      saturation: 20,
    });
    assert.match(css, /brightness\(1\.1\)/);
    assert.match(css, /contrast\(0\.95\)/);
    assert.match(css, /saturate\(1\.2\)/);
  });
});
