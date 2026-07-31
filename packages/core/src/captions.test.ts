import assert from "node:assert/strict";
import { test } from "node:test";
import { sliceWordsToWindow, wordsToCues } from "./captions";

test("wordsToCues groups by maxWords", () => {
  const words = [
    { start: 0, end: 0.2, text: "hola" },
    { start: 0.2, end: 0.4, text: "mundo" },
    { start: 0.4, end: 0.6, text: "desde" },
    { start: 0.6, end: 0.8, text: "aquí" },
    { start: 0.8, end: 1.0, text: "ya" },
    { start: 1.0, end: 1.2, text: "está" },
  ];
  const cues = wordsToCues(words, 5);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, "hola mundo desde aquí ya");
  assert.equal(cues[0].start, 0);
  assert.equal(cues[0].end, 1.0);
  assert.equal(cues[1].text, "está");
  assert.equal(cues[1].start, 1.0);
  assert.equal(cues[1].end, 1.2);
});

test("wordsToCues empty", () => {
  assert.deepEqual(wordsToCues([]), []);
});

test("sliceWordsToWindow keeps edge-overlapping words", () => {
  const words = [
    { start: 0.8, end: 1.2, text: "edge" },
    { start: 1.0, end: 1.4, text: "inside" },
    { start: 2.0, end: 2.3, text: "after" },
  ];
  const sliced = sliceWordsToWindow(words, 1.0, 2.0);
  assert.equal(sliced.length, 2);
  assert.equal(sliced[0].text, "edge");
  assert.equal(sliced[0].start, 0);
  assert.ok(Math.abs(sliced[0].end - 0.2) < 1e-9);
  assert.equal(sliced[1].text, "inside");
  assert.equal(sliced[1].start, 0);
  assert.ok(Math.abs(sliced[1].end - 0.4) < 1e-9);
});

test("sliceWordsToWindow empty / invalid window", () => {
  assert.deepEqual(sliceWordsToWindow([], 0, 1), []);
  assert.deepEqual(
    sliceWordsToWindow([{ start: 0, end: 1, text: "x" }], 2, 2),
    [],
  );
});
