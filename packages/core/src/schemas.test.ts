import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createJobBodySchema,
  patchProjectBodySchema,
  stepOptionsSchema,
} from "./schemas";

describe("stepOptionsSchema", () => {
  it("accepts silence-cut options", () => {
    const r = stepOptionsSchema.safeParse({
      thresholdDb: -35,
      minSilenceMs: 400,
      padMs: 120,
    });
    assert.equal(r.success, true);
  });

  it("rejects unknown keys", () => {
    const r = stepOptionsSchema.safeParse({ evil: true });
    assert.equal(r.success, false);
  });

  it("rejects absurd durations", () => {
    const r = stepOptionsSchema.safeParse({ minSilenceMs: 999_999 });
    assert.equal(r.success, false);
  });
});

describe("createJobBodySchema", () => {
  it("requires known step keys", () => {
    const bad = createJobBodySchema.safeParse({
      projectId: "abc",
      steps: [{ key: "not-a-step" }],
    });
    assert.equal(bad.success, false);

    const good = createJobBodySchema.safeParse({
      projectId: "abc",
      steps: [{ key: "probe" }],
    });
    assert.equal(good.success, true);

    const preview = createJobBodySchema.safeParse({
      projectId: "abc",
      type: "preview",
      assetId: "asset_abcdefgh",
      steps: [{ key: "timeline-preview" }],
    });
    assert.equal(preview.success, true);
  });
});

describe("patchProjectBodySchema timeline size", () => {
  it("rejects oversized timeline json", () => {
    const huge = { blob: "x".repeat(5_000_001) };
    const r = patchProjectBodySchema.safeParse({ timeline: huge });
    assert.equal(r.success, false);
  });

  it("accepts small timeline", () => {
    const r = patchProjectBodySchema.safeParse({
      timeline: { tracks: [] },
    });
    assert.equal(r.success, true);
  });
});
