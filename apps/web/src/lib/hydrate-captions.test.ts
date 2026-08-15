import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createId, type Project } from "@video-studio/core";
import {
  applyCaptionCuesToProject,
  parseSrt,
} from "./hydrate-captions";

function emptyProject(): Project {
  const now = new Date().toISOString();
  return {
    id: createId(),
    name: "t",
    fps: 30,
    width: 1280,
    height: 720,
    tracks: [
      {
        id: createId(),
        type: "video",
        name: "V1",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
    ],
    assetIds: ["asset-1"],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };
}

describe("parseSrt", () => {
  it("parses basic cues", () => {
    const cues = parseSrt(`1
00:00:00,000 --> 00:00:01,500
Hola mundo

2
00:00:01,500 --> 00:00:03,000
Segunda línea
`);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].text, "Hola mundo");
    assert.equal(cues[0].start, 0);
    assert.equal(cues[0].end, 1.5);
  });
});

describe("applyCaptionCuesToProject", () => {
  it("creates a caption track with clips", () => {
    const next = applyCaptionCuesToProject(emptyProject(), [
      { start: 0, end: 1, text: "hola" },
    ]);
    const track = next.tracks.find((t) => t.type === "caption");
    assert.ok(track);
    assert.equal(track!.clips.length, 1);
    assert.equal(track!.clips[0].label, "hola");
  });
});
