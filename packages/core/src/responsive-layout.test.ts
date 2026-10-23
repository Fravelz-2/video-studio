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
