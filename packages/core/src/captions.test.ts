import assert from "node:assert/strict";
import { test } from "node:test";
import { wordsToCues } from "./captions";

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
