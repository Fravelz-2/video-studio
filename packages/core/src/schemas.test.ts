import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createJobBodySchema,
  createTemplateBodySchema,
  fromTemplateBodySchema,
  patchProjectBodySchema,
  stepOptionsSchema,
  templateVariableValuesSchema,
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

describe("template schemas", () => {
  it("validates color hex on values", () => {
    assert.equal(
      templateVariableValuesSchema.safeParse({ color: "red" }).success,
      false,
    );
    assert.equal(
      templateVariableValuesSchema.safeParse({ color: "#abc" }).success,
      true,
    );
    assert.equal(
      templateVariableValuesSchema.safeParse({ color: "#aabbcc" }).success,
      true,
    );
  });

  it("requires projectId / templateId", () => {
    assert.equal(createTemplateBodySchema.safeParse({}).success, false);
    assert.equal(
      createTemplateBodySchema.safeParse({ projectId: "p1" }).success,
      true,
    );
    assert.equal(fromTemplateBodySchema.safeParse({}).success, false);
    assert.equal(
      fromTemplateBodySchema.safeParse({
        templateId: "t1",
        values: { url: "https://x.test" },
      }).success,
      true,
    );
  });
});
