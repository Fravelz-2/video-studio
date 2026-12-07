import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chunksToWords } from "./chunks-to-words";

describe("chunksToWords", () => {
  it("spreads a segment across its words by length", () => {
    const words = chunksToWords([{ text: " Hola mundo", timestamp: [1, 2] }]);
    assert.equal(words.length, 2);
    assert.equal(words[0]!.text, "Hola");
    assert.equal(words[0]!.start, 1);
    assert.ok(Math.abs(words[1]!.end - 2) < 1e-9);
    assert.ok(Math.abs(words[0]!.end - words[1]!.start) < 1e-9);
  });

  it("closes open-ended segments and skips empty ones", () => {
    const words = chunksToWords([
      { text: "   ", timestamp: [0, 1] },
      { text: "fin", timestamp: [5, null] },
    ]);
    assert.deepEqual(words, [{ start: 5, end: 7, text: "fin" }]);
  });
});
