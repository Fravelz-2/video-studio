import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clipUsesClientOnlyVisuals,
  timelineUsesClientOnlyVisuals,
} from "./client-only-visuals.ts";
import type { Clip, Project, Track } from "./types.ts";

function clip(partial: Partial<Clip> = {}): Clip {
  return {
    id: "c1",
    assetId: "a1",
    start: 0,
    duration: 2,
    in: 0,
    out: 2,
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    effects: [],
    ...partial,
  };
}

function projectWith(clips: Clip[]): Project {
  const track: Track = {
    id: "t1",
    type: "video",
    name: "V1",
    muted: false,
    locked: false,
    hidden: false,
    clips,
  };
  return {
    id: "p1",
    name: "P",
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [track],
    assetIds: ["a1"],
    markers: [],
    createdAt: "",
    updatedAt: "",
  };
}

describe("client-only visuals", () => {
  it("ignores speed/opacity/gain", () => {
    assert.equal(
      clipUsesClientOnlyVisuals(
        clip({ effects: [{ type: "speed", rate: 1.5 }] }),
      ),
      false,
    );
  });

  it("detects filter stack, mask, and transition", () => {
    assert.equal(
      clipUsesClientOnlyVisuals(
        clip({ effects: [{ type: "filter", id: "blur", amount: 0.4 }] }),
      ),
      true,
    );
    assert.equal(
      clipUsesClientOnlyVisuals(
        clip({
          mask: { kind: "rect", x: 0, y: 0, w: 1, h: 1, feather: 0, invert: false },
        }),
      ),
      true,
    );
    assert.equal(
      timelineUsesClientOnlyVisuals(
        projectWith([
          clip({ transitionOut: { type: "wipe", durationSec: 0.4 } }),
        ]),
      ),
      true,
    );
  });
});
