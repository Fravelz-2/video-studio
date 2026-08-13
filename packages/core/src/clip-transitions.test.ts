import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TRANSITION_CATALOG,
  transitionGeometry,
  transitionNeedsPeek,
  transitionProgress,
} from "./clip-transitions.ts";
import {
  clipTransitionInMul,
  clipTransitionOutMul,
} from "./clip-effects.ts";
import { resolvePlaybackAt } from "./resolve-playback.ts";
import type { Clip, Project, Track } from "./types.ts";
import { DEFAULT_TRANSFORM } from "./types.ts";

function baseClip(partial: Partial<Clip> & { id: string }): Clip {
  return {
    assetId: "a1",
    start: 0,
    duration: 4,
    in: 0,
    out: 4,
    transform: { ...DEFAULT_TRANSFORM },
    effects: [],
    ...partial,
  };
}

function projectWithClips(clips: Clip[]): Project {
  const track: Track = {
    id: "t1",
    type: "video",
    name: "V1",
    muted: false,
    locked: false,
    hidden: false,
    clips,
  };
  const now = new Date().toISOString();
  return {
    id: "p1",
    name: "test",
    fps: 30,
    width: 1080,
    height: 1920,
    tracks: [track],
    assetIds: ["a1"],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };
}

describe("clip-transitions", () => {
  it("catalog includes wipe slide zoom and fade", () => {
    const ids = TRANSITION_CATALOG.map((t) => t.id);
    assert.ok(ids.includes("fade"));
    assert.ok(ids.includes("crossfade"));
    assert.ok(ids.includes("wipe-left"));
    assert.ok(ids.includes("slide-right"));
    assert.ok(ids.includes("zoom-in"));
  });

  it("wipeLeft in geometry grows clipRect", () => {
    const start = transitionGeometry("wipe", "left", 0, "in");
    const mid = transitionGeometry("wipe", "left", 0.5, "in");
    const end = transitionGeometry("wipe", "left", 1, "in");
    assert.equal(start.clipRect?.w ?? 0, 0);
    assert.ok(Math.abs((mid.clipRect?.w ?? 0) - 0.5) < 1e-6);
    assert.ok(Math.abs((end.clipRect?.w ?? 0) - 1) < 1e-6);
    assert.equal(mid.opacity, 1);
  });

  it("slideRight in geometry translates from the right", () => {
    const start = transitionGeometry("slide", "right", 0, "in");
    const end = transitionGeometry("slide", "right", 1, "in");
    assert.ok(start.translateX > 0.9);
    assert.ok(Math.abs(end.translateX) < 1e-6);
  });

  it("fade legacy without direction still fades opacity", () => {
    const clip = baseClip({
      id: "c1",
      transitionOut: { type: "fade", durationSec: 1 },
    });
    assert.equal(clipTransitionOutMul(clip, 3.5), 0.5);
    assert.equal(transitionNeedsPeek("fade"), false);
    assert.equal(transitionNeedsPeek("wipe"), true);
  });

  it("wipe does not fade outgoing opacity", () => {
    const clip = baseClip({
      id: "c1",
      transitionOut: { type: "wipe", durationSec: 1, direction: "left" },
    });
    assert.equal(clipTransitionOutMul(clip, 3.5), 1);
    assert.ok(Math.abs(transitionProgress(clip, 3.5) - 0.5) < 1e-6);
  });

  it("peek next clip during wipe like crossfade", () => {
    const a = baseClip({
      id: "a",
      start: 0,
      duration: 4,
      transitionOut: { type: "wipe", durationSec: 1, direction: "left" },
    });
    const b = baseClip({ id: "b", start: 4, duration: 4 });
    const frame = resolvePlaybackAt(projectWithClips([a, b]), 3.5);
    const ids = frame.videoLayers.map((l) => l.clip.id);
    assert.ok(ids.includes("a"));
    assert.ok(ids.includes("b"));
    const incoming = frame.videoLayers.find((l) => l.clip.id === "b");
    assert.equal(incoming?.transition?.type, "wipe");
    assert.equal(incoming?.transition?.role, "in");
    assert.ok(Math.abs((incoming?.transition?.progress ?? 0) - 0.5) < 1e-6);
  });

  it("crossfade-in mul still works", () => {
    const prev = baseClip({
      id: "prev",
      transitionOut: { type: "crossfade", durationSec: 1 },
    });
    const next = baseClip({ id: "next", start: 4, duration: 4 });
    assert.ok(Math.abs(clipTransitionInMul(next, prev, 3.5) - 0.5) < 1e-6);
  });
});
