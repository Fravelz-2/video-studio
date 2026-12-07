import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compositionDuration,
  contentDuration,
  timelineDurationFloor,
} from "./resolve-playback";
import {
  DEFAULT_STUDIO_EXTRAS,
  DEFAULT_TIMELINE_DURATION_SEC,
} from "./studio-extras";
import type { Project, Track } from "./types";
import { DEFAULT_TRANSFORM } from "./types";

function emptyProject(partial?: Partial<Project>): Project {
  const now = new Date().toISOString();
  const track: Track = {
    id: "t1",
    type: "video",
    name: "V1",
    muted: false,
    locked: false,
    hidden: false,
    clips: [],
  };
  return {
    id: "p1",
    name: "test",
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [track],
    assetIds: [],
    markers: [],
    studio: { ...DEFAULT_STUDIO_EXTRAS },
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

describe("compositionDuration", () => {
  it("defaults empty project to the default duration", () => {
    const p = emptyProject();
    assert.equal(compositionDuration(p), DEFAULT_TIMELINE_DURATION_SEC);
    assert.equal(contentDuration(p), 0);
    assert.equal(timelineDurationFloor(p), DEFAULT_TIMELINE_DURATION_SEC);
  });

  it("uses manual floor when longer than content", () => {
    const p = emptyProject({
      studio: {
        ...DEFAULT_STUDIO_EXTRAS,
        timelineDurationSec: 25,
      },
    });
    assert.equal(compositionDuration(p), 25);
  });

  it("extends with clips beyond the floor", () => {
    const p = emptyProject();
    p.tracks[0]!.clips = [
      {
        id: "c1",
        assetId: "a1",
        start: 0,
        duration: 40,
        in: 0,
        out: 40,
        transform: { ...DEFAULT_TRANSFORM },
        effects: [],
      },
    ];
    assert.equal(contentDuration(p), 40);
    assert.equal(compositionDuration(p), 40);
  });

  it("ends with the content when clips are shorter than the manual duration", () => {
    const p = emptyProject({
      studio: { ...DEFAULT_STUDIO_EXTRAS, timelineDurationSec: 10 },
    });
    p.tracks[0]!.clips = [
      {
        id: "c1",
        assetId: "a1",
        start: 0,
        duration: 6,
        in: 0,
        out: 6,
        transform: { ...DEFAULT_TRANSFORM },
        effects: [],
      },
    ];
    assert.equal(compositionDuration(p), 6);
  });

  it("extends with canvas elements even without video clips", () => {
    const p = emptyProject({
      studio: {
        ...DEFAULT_STUDIO_EXTRAS,
        timelineDurationSec: 10,
        canvasElements: [
          {
            id: "e1",
            type: "text",
            content: "Hola",
            fontFamily: "Inter",
            fontSize: 24,
            fontWeight: "normal",
            color: "#fff",
            x: 10,
            y: 10,
            width: 40,
            height: 10,
            rotation: 0,
            opacity: 1,
            zIndex: 1,
            start: 5,
            duration: 20,
          },
        ],
      },
    });
    assert.equal(contentDuration(p), 25);
    assert.equal(compositionDuration(p), 25);
  });

  it("ignores elements without explicit duration for content end", () => {
    const p = emptyProject({
      studio: {
        ...DEFAULT_STUDIO_EXTRAS,
        timelineDurationSec: 12,
        canvasElements: [
          {
            id: "e1",
            type: "text",
            content: "Full",
            fontFamily: "Inter",
            fontSize: 24,
            fontWeight: "normal",
            color: "#fff",
            x: 10,
            y: 10,
            width: 40,
            height: 10,
            rotation: 0,
            opacity: 1,
            zIndex: 1,
            start: 0,
          },
        ],
      },
    });
    assert.equal(contentDuration(p), 0);
    assert.equal(compositionDuration(p), 12);
  });
});
