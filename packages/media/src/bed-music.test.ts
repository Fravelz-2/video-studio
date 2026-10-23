import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildBedMusicDuckFilter } from "./bed-music";

describe("buildBedMusicDuckFilter", () => {
  it("uses sidechaincompress and amix", () => {
    const f = buildBedMusicDuckFilter(0.14);
    assert.match(f, /sidechaincompress/);
    assert.match(f, /amix=inputs=2/);
    assert.match(f, /volume=0\.14/);
    assert.match(f, /\[a\]$/);
  });

  it("clamps volume", () => {
    const f = buildBedMusicDuckFilter(99);
    assert.match(f, /volume=1/);
  });
});
