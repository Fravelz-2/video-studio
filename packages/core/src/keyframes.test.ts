import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyEasing,
  clampTracksToDuration,
  createKeyframe,
  interpolateNumber,
  sampleTrack,
} from "./keyframes";
import { resolveClipVisualAt } from "./resolve-animation";
import { migrateProjectAnimation } from "./migrate-animation";
import {
  upsertClipKeyframe,
  applyClipAnimationPreset,
  moveClipKeyframe,
} from "./mutators/keyframes";
import { DEFAULT_TRANSFORM, type Project } from "./types";
import { DEFAULT_STUDIO_EXTRAS } from "./studio-extras";

describe("interpolateNumber", () => {
  it("holds outside range and lerps linearly", () => {
    const kfs = [
      createKeyframe(0, 0, "linear"),
      createKeyframe(2, 10, "linear"),
    ];
    assert.equal(interpolateNumber(kfs, -1), 0);
    assert.equal(interpolateNumber(kfs, 0), 0);
    assert.equal(interpolateNumber(kfs, 1), 5);
    assert.equal(interpolateNumber(kfs, 2), 10);
    assert.equal(interpolateNumber(kfs, 3), 10);
  });

  it("applies easeOut between keyframes", () => {
    const kfs = [
      createKeyframe(0, 0, "easeOut"),
      createKeyframe(1, 100, "linear"),
    ];
    const mid = interpolateNumber(kfs, 0.5)!;
    assert.ok(mid > 50, `easeOut mid should be > 50, got ${mid}`);
    assert.ok(mid < 100);
  });
});

describe("applyEasing", () => {
  it("maps 0 and 1 to endpoints", () => {
    for (const id of [
      "linear",
      "easeIn",
      "easeOut",
      "easeInOut",
      "easeOutQuart",
      "easeInOutQuart",
    ] as const) {
      assert.equal(applyEasing(id, 0), 0);
      assert.equal(applyEasing(id, 1), 1);
    }
  });
});

describe("resolveClipVisualAt", () => {
  it("uses base transform when no animation", () => {
    const clip = {
      id: "c1",
      assetId: "a1",
      start: 0,
      duration: 5,
      in: 0,
      out: 5,
      transform: { ...DEFAULT_TRANSFORM, x: 10, scaleX: 2 },
      effects: [{ type: "opacity" as const, value: 0.5 }],
    };
    const r = resolveClipVisualAt(clip, 2);
    assert.equal(r.transform.x, 10);
    assert.equal(r.transform.scaleX, 2);
    assert.equal(r.opacity, 0.5);
    assert.equal(r.localT, 2);
  });

  it("overrides with keyframes", () => {
    const clip = {
      id: "c1",
      assetId: "a1",
      start: 1,
      duration: 4,
      in: 0,
      out: 4,
      transform: { ...DEFAULT_TRANSFORM },
      effects: [] as [],
      animation: [
        {
          property: "opacity" as const,
          keyframes: [
            createKeyframe(0, 0, "linear"),
            createKeyframe(2, 1, "linear"),
          ],
        },
      ],
    };
    assert.equal(resolveClipVisualAt(clip, 1).opacity, 0);
    assert.equal(resolveClipVisualAt(clip, 2).opacity, 0.5);
    assert.equal(resolveClipVisualAt(clip, 3).opacity, 1);
  });
});

describe("sampleTrack", () => {
  it("falls back when empty", () => {
    assert.equal(sampleTrack(undefined, "x", 0, 7), 7);
  });
});

describe("clampTracksToDuration", () => {
  it("dedupes non-adjacent keyframes that collide after clamp", () => {
    const tracks = [
      {
        property: "opacity" as const,
        keyframes: [
          { id: "a", t: 10, value: 1, easingOut: "linear" as const },
          { id: "b", t: 0, value: 0, easingOut: "linear" as const },
          { id: "c", t: 8, value: 0.5, easingOut: "linear" as const },
        ],
      },
    ];
    const clamped = clampTracksToDuration(tracks, 5);
    const kfs = clamped?.[0]?.keyframes ?? [];
    assert.equal(kfs.length, 2);
    assert.equal(kfs[0]!.t, 0);
    assert.equal(kfs[0]!.value, 0);
    assert.equal(kfs[1]!.t, 5);
    // Later original time (t=10) wins over t=8 when both clamp to duration.
    assert.equal(kfs[1]!.id, "a");
    assert.equal(kfs[1]!.value, 1);
  });
});

describe("mutators", () => {
  function emptyProject(): Project {
    return {
      id: "p",
      name: "t",
      fps: 30,
      width: 1920,
      height: 1080,
      tracks: [
        {
          id: "t1",
          type: "video",
          name: "V1",
          muted: false,
          locked: false,
          hidden: false,
          clips: [
            {
              id: "c1",
              assetId: "a1",
              start: 0,
              duration: 4,
              in: 0,
              out: 4,
              transform: { ...DEFAULT_TRANSFORM },
              effects: [],
            },
          ],
        },
      ],
      assetIds: [],
      markers: [],
      createdAt: "",
      updatedAt: "",
    };
  }

  it("upserts keyframes and applies fadeIn preset", () => {
    let p = emptyProject();
    p = upsertClipKeyframe(p, "c1", "x", 1, 20);
    const clip = p.tracks[0]!.clips[0]!;
    assert.equal(clip.animation?.[0]?.keyframes.length, 1);
    p = applyClipAnimationPreset(p, "c1", "fadeIn", { duration: 0.5 });
    const opacity = resolveClipVisualAt(p.tracks[0]!.clips[0]!, 0).opacity;
    assert.equal(opacity, 0);
  });

  it("merges keyframes when move lands on another time", () => {
    let p = emptyProject();
    p = upsertClipKeyframe(p, "c1", "opacity", 0, 0);
    p = upsertClipKeyframe(p, "c1", "opacity", 2, 1);
    const kfs = p.tracks[0]!.clips[0]!.animation!.find(
      (tr) => tr.property === "opacity",
    )!.keyframes;
    const movingId = kfs.find((kf) => kf.t === 2)!.id;
    p = moveClipKeyframe(p, "c1", "opacity", movingId, 0);
    const next = p.tracks[0]!.clips[0]!.animation!.find(
      (tr) => tr.property === "opacity",
    )!.keyframes;
    assert.equal(next.length, 1);
    assert.equal(next[0]!.id, movingId);
    assert.equal(next[0]!.t, 0);
    assert.equal(next[0]!.value, 1);
  });
});

describe("migrateProjectAnimation", () => {
  it("folds zoomFragments into studio.animation", () => {
    const project: Project = {
      id: "p",
      name: "t",
      fps: 30,
      width: 1920,
      height: 1080,
      tracks: [],
      assetIds: [],
      markers: [],
      studio: {
        ...DEFAULT_STUDIO_EXTRAS,
        zoomFragments: [
          {
            id: "z1",
            startTime: 1,
            endTime: 3,
            zoomLevel: 5,
            speed: 5,
            focusX: 40,
            focusY: 60,
          },
        ],
      },
      createdAt: "",
      updatedAt: "",
    };
    const next = migrateProjectAnimation(project);
    assert.equal(next.studio?.zoomFragments.length, 0);
    assert.ok((next.studio?.animation?.length ?? 0) > 0);
  });
});
