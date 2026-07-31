import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { measureTextBlock, wrapTextToLines } from "./text-layout";

/** Mock: each character is 10px wide (spaces included). */
const measure = (s: string) => s.length * 10;

describe("wrapTextToLines", () => {
  it("keeps short text on one line", () => {
    assert.deepEqual(wrapTextToLines("hola", 100, measure), ["hola"]);
  });

  it("preserves explicit newlines", () => {
    assert.deepEqual(wrapTextToLines("a\nb", 1000, measure), ["a", "b"]);
  });

  it("wraps at spaces when a paragraph exceeds maxWidth", () => {
    // "hello world" = 11 chars = 110px; max 60 → "hello" (50) + "world" (50)
    assert.deepEqual(wrapTextToLines("hello world", 60, measure), [
      "hello",
      "world",
    ]);
  });

  it("wraps longer phrases across multiple lines at spaces", () => {
    assert.deepEqual(
      wrapTextToLines("one two three four", 80, measure),
      ["one two", "three", "four"],
    );
  });

  it("keeps an overlong single word on its own line", () => {
    // 12 chars = 120px > 50 — cannot split without spaces
    assert.deepEqual(wrapTextToLines("supercalifra", 50, measure), [
      "supercalifra",
    ]);
  });

  it("wraps each paragraph independently", () => {
    assert.deepEqual(
      wrapTextToLines("hello world\nfoo bar baz", 60, measure),
      ["hello", "world", "foo", "bar", "baz"],
    );
  });

  it("collapses empty trailing lines from content but keeps blank paragraphs", () => {
    assert.deepEqual(wrapTextToLines("a\n\nb", 1000, measure), ["a", "", "b"]);
  });
});

describe("measureTextBlock", () => {
  it("reports max line width and stacked height", () => {
    const lines = ["hi", "hello"];
    const { contentW, contentH } = measureTextBlock(lines, 12, measure);
    assert.equal(contentW, 50); // "hello"
    assert.equal(contentH, 24);
  });
});
