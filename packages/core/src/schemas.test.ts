import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createJobBodySchema,
  createTemplateBodySchema,
  fromTemplateBodySchema,
  MIN_HIGHLIGHT_DURATION_SEC,
  patchProjectBodySchema,
  resumeJobBodySchema,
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

describe("resumeJobBodySchema", () => {
  it("accepts valid selected highlights", () => {
    const r = resumeJobBodySchema.safeParse({
      selectedHighlights: [
        { start: 1, end: 1 + MIN_HIGHLIGHT_DURATION_SEC + 0.1, score: 0.8 },
      ],
    });
    assert.equal(r.success, true);
  });

  it("rejects inverted or too-short ranges", () => {
    assert.equal(
      resumeJobBodySchema.safeParse({
        selectedHighlights: [{ start: 2, end: 1 }],
      }).success,
      false,
    );
    assert.equal(
      resumeJobBodySchema.safeParse({
        selectedHighlights: [
          { start: 0, end: MIN_HIGHLIGHT_DURATION_SEC },
        ],
      }).success,
      false,
    );
  });

  it("requires at least one highlight", () => {
    assert.equal(
      resumeJobBodySchema.safeParse({ selectedHighlights: [] }).success,
      false,
    );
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

  it("accepts clip effect filter mask and transition", () => {
    const r = patchProjectBodySchema.safeParse({
      timeline: {
        tracks: [
          {
            id: "t1",
            type: "video",
            clips: [
              {
                id: "c1",
                assetId: "a1",
                start: 0,
                duration: 2,
                in: 0,
                out: 2,
                effects: [{ type: "filter", id: "grayscale", amount: 1 }],
                transitionOut: { type: "fade", durationSec: 0.4 },
                mask: {
                  kind: "rect",
                  x: 0,
                  y: 0,
                  w: 1,
                  h: 1,
                  feather: 0,
                  invert: false,
                },
              },
            ],
          },
        ],
      },
    });
    assert.equal(r.success, true);
  });

  it("rejects unknown filter id and bad mask", () => {
    assert.equal(
      patchProjectBodySchema.safeParse({
        timeline: {
          tracks: [
            {
              id: "t1",
              type: "video",
              clips: [
                {
                  id: "c1",
                  assetId: "a1",
                  start: 0,
                  duration: 1,
                  in: 0,
                  out: 1,
                  effects: [{ type: "filter", id: "nuke" }],
                },
              ],
            },
          ],
        },
      }).success,
      false,
    );
    assert.equal(
      patchProjectBodySchema.safeParse({
        timeline: {
          tracks: [
            {
              id: "t1",
              type: "video",
              clips: [
                {
                  id: "c1",
                  assetId: "a1",
                  start: 0,
                  duration: 1,
                  in: 0,
                  out: 1,
                  mask: {
                    kind: "star",
                    x: 0,
                    y: 0,
                    w: 1,
                    h: 1,
                    feather: 0,
                    invert: false,
                  },
                },
              ],
            },
          ],
        },
      }).success,
      false,
    );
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

  it("accepts video asset id in values and bindings", () => {
    assert.equal(
      templateVariableValuesSchema.safeParse({ video: "vid123" }).success,
      true,
    );
    assert.equal(
      createTemplateBodySchema.safeParse({
        projectId: "p1",
        bindings: [
          {
            variableKey: "video",
            target: {
              kind: "clipAssetId",
              trackId: "t1",
              clipId: "c1",
            },
          },
        ],
      }).success,
      true,
    );
  });
});
