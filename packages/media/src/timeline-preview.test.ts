import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filmstripFps, filmstripTileWidth } from "./timeline-preview";

describe("filmstripFps", () => {
  it("aims ~1 tile per 2s capped", () => {
    assert.equal(filmstripFps(10), 0.5);
    assert.equal(filmstripFps(120), 0.5);
    assert.ok(filmstripFps(1) >= 1);
  });
});

describe("filmstripTileWidth", () => {
  it("keeps tiles readable on the timeline", () => {
    assert.equal(filmstripTileWidth(), 80);
  });
});
