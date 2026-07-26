import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clipFilterCss,
  clipFilterId,
  clipSpeedRate,
  clipTransitionInMul,
  clipTransitionOutMul,
  setClipEffect,
} from "./clip-effects.ts";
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
});
