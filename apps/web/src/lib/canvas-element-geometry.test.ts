import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clientToCompositionPct,
  resizeFromCorner,
} from "./canvas-element-geometry";

describe("clientToCompositionPct", () => {
  it("maps pointer into composition percentages", () => {
    const layer = { left: 100, top: 50, width: 200, height: 100 };
    assert.deepEqual(clientToCompositionPct(100, 50, layer), { x: 0, y: 0 });
    assert.deepEqual(clientToCompositionPct(200, 100, layer), { x: 50, y: 50 });
    assert.deepEqual(clientToCompositionPct(300, 150, layer), {
      x: 100,
      y: 100,
    });
  });
});

describe("resizeFromCorner", () => {
  const orig = { x: 20, y: 10, width: 40, height: 20 };

  it("keeps size when SE pointer stays on the SE corner", () => {
    const next = resizeFromCorner(
      "se",
      { x: 60, y: 30 },
      orig,
      false,
    );
    assert.equal(next.x, 20);
    assert.equal(next.y, 10);
    assert.equal(next.width, 40);
    assert.equal(next.height, 20);
  });

  it("grows SE free resize with the pointer", () => {
    const next = resizeFromCorner(
      "se",
      { x: 80, y: 50 },
      orig,
      false,
    );
    assert.deepEqual(next, { x: 20, y: 10, width: 60, height: 40 });
  });

  it("moves NW corner and grows toward the fixed SE", () => {
    const next = resizeFromCorner(
      "nw",
      { x: 10, y: 5 },
      orig,
      false,
    );
    assert.deepEqual(next, { x: 10, y: 5, width: 50, height: 25 });
  });

  it("does not jump when pointer is at the corner in composition space", () => {
    // Regression: measuring against the element rect made SE ≈ (100,100)
    // while orig uses composition %, producing a huge jump.
    const next = resizeFromCorner(
      "se",
      { x: orig.x + orig.width, y: orig.y + orig.height },
      orig,
      true,
    );
    assert.ok(Math.abs(next.width - orig.width) < 0.01);
    assert.ok(Math.abs(next.height - orig.height) < 0.01);
  });
});
