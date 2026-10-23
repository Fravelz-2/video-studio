import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clipFilterCss,
  clipFilterId,
  clipSpeedRate,
  clipTransitionInMul,
  clipTransitionOutMul,
  defaultFilterAmount,
  resolveClipFx,
  setClipEffect,
} from "./clip-effects.ts";
import {
  addCatalogEffect,
  effectParamValue,
  toggleEffectEnabled,
  updateEffectParams,
} from "./effect-catalog.ts";
import type { Clip } from "./types.ts";

function baseClip(partial: Partial<Clip> = {}): Clip {
  return {
    id: "c1",
    assetId: "a1",
    start: 0,
    duration: 4,
    in: 0,
    out: 4,
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    effects: [],
    ...partial,
  };
}

describe("clip-effects", () => {
  it("reads speed and filter from effects", () => {
    const clip = baseClip({
      effects: [
        { type: "speed", rate: 2 },
        { type: "filter", id: "sepia" },
      ],
    });
    assert.equal(clipSpeedRate(clip), 2);
    assert.equal(clipFilterId(clip), "sepia");
    assert.match(clipFilterCss(clip), /sepia/);
  });

  it("clamps speed", () => {
    assert.equal(
      clipSpeedRate(baseClip({ effects: [{ type: "speed", rate: 99 }] })),
      4,
    );
  });

  it("fades out with transitionOut", () => {
    const clip = baseClip({
      transitionOut: { type: "fade", durationSec: 1 },
    });
    assert.equal(clipTransitionOutMul(clip, 2.5), 1);
    assert.ok(Math.abs(clipTransitionOutMul(clip, 3.5) - 0.5) < 1e-6);
    assert.equal(clipTransitionOutMul(clip, 4), 0);
  });

  it("crossfade-in from previous abutting clip", () => {
    const prev = baseClip({
      id: "prev",
      start: 0,
      duration: 4,
      transitionOut: { type: "crossfade", durationSec: 1 },
    });
    const next = baseClip({ id: "next", start: 4, duration: 4 });
    assert.ok(Math.abs(clipTransitionInMul(next, prev, 3.5) - 0.5) < 1e-6);
    assert.equal(clipTransitionInMul(next, prev, 2), 1);
  });

  it("setClipEffect replaces or removes", () => {
    const a = setClipEffect([], "speed", { type: "speed", rate: 1.5 });
    assert.deepEqual(a, [{ type: "speed", rate: 1.5 }]);
    const b = setClipEffect(a, "speed", null);
    assert.deepEqual(b, []);
  });

  it("resolveClipFx stacks CSS filters and keeps vignette as overlay", () => {
    const clip = baseClip({
      effects: [
        { type: "filter", id: "blur", amount: 6 },
        { type: "filter", id: "saturate", amount: 1.4 },
        { type: "filter", id: "vignette", amount: 0.6, softness: 0.4 },
      ],
    });
    const fx = resolveClipFx(clip);
    assert.match(fx.cssFilter, /blur\(6px\)/);
    assert.match(fx.cssFilter, /saturate\(1\.4\)/);
    assert.equal(fx.overlays.length, 1);
    assert.equal(fx.overlays[0]?.kind, "vignette");
    assert.ok(Math.abs((fx.overlays[0]?.amount ?? 0) - 0.6) < 1e-6);
  });

  it("legacy grayscale without amount still resolves", () => {
    const clip = baseClip({
      effects: [{ type: "filter", id: "grayscale" }],
    });
    assert.equal(clipFilterId(clip), "grayscale");
    assert.match(clipFilterCss(clip), /grayscale/);
    const fx = resolveClipFx(clip);
    assert.match(fx.cssFilter, /grayscale/);
    assert.equal(fx.overlays.length, 0);
  });

  it("bypassed filter is omitted from resolveClipFx", () => {
    let effects = addCatalogEffect([], "filter-blur");
    effects = addCatalogEffect(effects, "filter-vignette");
    const blur = effects.find((e) => e.type === "filter" && e.id === "blur");
    assert.ok(blur?.stackId);
    effects = toggleEffectEnabled(effects, blur!.stackId!);
    const fx = resolveClipFx(baseClip({ effects }));
    assert.equal(fx.cssFilter === "none" || !/blur/.test(fx.cssFilter), true);
    assert.equal(fx.overlays.length, 1);
  });

  it("updateEffectParams writes amount on a stacked filter", () => {
    let effects = addCatalogEffect([], "filter-blur");
    const id = effects[0]?.stackId;
    assert.ok(id);
    effects = updateEffectParams(effects, id!, { amount: 12 });
    assert.equal(effectParamValue(effects[0]!, "amount"), 12);
    assert.equal(defaultFilterAmount("blur"), 4);
  });
});
