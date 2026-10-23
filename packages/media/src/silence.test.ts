import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SILENCE_ENCODE_ARGS,
  silenceConcatArgs,
  silenceCutPartArgs,
} from "./silence";

describe("silence encode args", () => {
  it("reencodes parts with libx264/aac instead of copy", () => {
    const args = silenceCutPartArgs("in.mp4", "out.part0.mp4", 1, 2);
    assert.ok(!args.includes("copy"));
    assert.ok(args.includes("libx264"));
    assert.ok(args.includes("aac"));
    assert.deepEqual(
      args.slice(args.indexOf("-c:v"), args.indexOf("-c:v") + SILENCE_ENCODE_ARGS.length),
      [...SILENCE_ENCODE_ARGS],
    );
  });

  it("reencodes concat the same way", () => {
    const args = silenceConcatArgs("list.txt", "out.mp4");
    assert.ok(!args.includes("copy"));
    assert.ok(args.includes("libx264"));
    assert.ok(args.includes("aac"));
  });
});
