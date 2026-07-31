import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatTimecode, parseTimecode } from "./timecode";

describe("parseTimecode", () => {
  it("parses bare seconds with fraction", () => {
    assert.equal(parseTimecode("1.5", 30), 1.5);
    assert.equal(parseTimecode("12.5", 30), 12.5);
    assert.equal(parseTimecode("90.25", 30), 90.25);
    assert.equal(parseTimecode("0.5", 30), 0.5);
    assert.equal(parseTimecode("2", 30), 2);
  });

  it("parses HH:MM:SS:FF and alt separators", () => {
    assert.equal(parseTimecode("01:02:03:15", 30), 3723.5);
    assert.equal(parseTimecode("01:02:03.15", 30), 3723.5);
    assert.equal(parseTimecode("01:02.15", 30), 62.5);
    // Frames clamp to fps-1 (30 → 29 @ 30fps).
    assert.equal(parseTimecode("1:30", 30), 1 + 29 / 30);
  });

  it("rejects empty and invalid ranges", () => {
    assert.equal(parseTimecode("", 30), null);
    assert.equal(parseTimecode("  ", 30), null);
    assert.equal(parseTimecode("01:99:00:00", 30), null);
    assert.equal(parseTimecode("abc", 30), null);
  });
});

describe("formatTimecode", () => {
  it("formats zero and known frame", () => {
    assert.equal(formatTimecode(0, 30), "00:00:00:00");
    assert.equal(formatTimecode(1.5, 30), "00:00:01:15");
  });

  it("guards non-finite input", () => {
    assert.equal(formatTimecode(Number.NaN, 30), "00:00:00:00");
  });
});
