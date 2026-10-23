import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAutoZoomScaleKeyframes,
  buildZoompanExprs,
  pickSpeechDensityPeaks,
  sampleScaleAt,
} from "./auto-zoom";

describe("pickSpeechDensityPeaks", () => {
  it("returns empty for empty transcript", () => {
    assert.deepEqual(pickSpeechDensityPeaks([]), []);
  });

  it("picks dense windows up to maxPeaks", () => {
    const words = [];
    for (let i = 0; i < 40; i++) {
      words.push({ start: i * 0.3, end: i * 0.3 + 0.2, text: `w${i}` });
    }
    // second dense burst later
    for (let i = 0; i < 40; i++) {
      words.push({
        start: 20 + i * 0.3,
        end: 20 + i * 0.3 + 0.2,
        text: `w${i}`,
      });
    }
    const peaks = pickSpeechDensityPeaks(words, {
      windowSec: 2.5,
      minWords: 6,
      maxPeaks: 4,
    });
    assert.ok(peaks.length >= 1);
    assert.ok(peaks.length <= 4);
    for (let i = 1; i < peaks.length; i++) {
      assert.ok(peaks[i] > peaks[i - 1]);
    }
  });
});

describe("buildAutoZoomScaleKeyframes", () => {
  it("starts and ends at scale 1", () => {
    const kfs = buildAutoZoomScaleKeyframes([2, 5], 10);
    assert.equal(kfs[0].value, 1);
    assert.equal(kfs[kfs.length - 1].value, 1);
    assert.ok(sampleScaleAt(kfs, 2) > 1);
  });
});

describe("buildZoompanExprs", () => {
  it("includes face-biased x expression", () => {
    const exprs = buildZoompanExprs(
      [
        { id: "a", t: 0, value: 1, easingOut: "linear" },
        { id: "b", t: 1, value: 1.1, easingOut: "linear" },
      ],
      { faceX: 0.35 },
    );
    assert.match(exprs.x, /0\.3500/);
    assert.ok(exprs.z.includes("if") || exprs.z.length > 0);
  });
});
