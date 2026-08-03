import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clamp,
  formatNudgeDraft,
  handleNumberArrowKey,
  nudgeNumber,
  parseNumericDraft,
  snap,
} from "./nudgeNumber";

describe("nudgeNumber", () => {
  it("increments and decrements by step", () => {
    assert.equal(nudgeNumber(28, "ArrowUp", { step: 1, shift: false }), 29);
    assert.equal(nudgeNumber(28, "ArrowDown", { step: 1, shift: false }), 27);
  });

  it("uses Shift for 10× step", () => {
    assert.equal(nudgeNumber(28, "ArrowUp", { step: 1, shift: true }), 38);
    assert.equal(
      nudgeNumber(1, "ArrowDown", { step: 0.05, shift: true, min: 0 }),
      0.5,
    );
  });

  it("clamps to min/max", () => {
    assert.equal(
      nudgeNumber(100, "ArrowUp", { step: 1, min: 0, max: 100, shift: false }),
      100,
    );
    assert.equal(
      nudgeNumber(0, "ArrowDown", { step: 1, min: 0, max: 100, shift: false }),
      0,
    );
  });

  it("snaps fractional steps", () => {
    assert.equal(nudgeNumber(0.1, "ArrowUp", { step: 0.05, shift: false }), 0.15);
  });
});

describe("parseNumericDraft / formatNudgeDraft", () => {
  it("parses suffixes and commas", () => {
    assert.equal(parseNumericDraft("12%"), 12);
    assert.equal(parseNumericDraft("90°"), 90);
    assert.equal(parseNumericDraft("1,5"), 1.5);
    assert.equal(parseNumericDraft(""), null);
  });

  it("formats draft by step", () => {
    assert.equal(formatNudgeDraft(28, 1), "28");
    assert.equal(formatNudgeDraft(0.15, 0.05), "0.15");
  });
});

describe("clamp / snap", () => {
  it("clamps and snaps", () => {
    assert.equal(clamp(5, 0, 3), 3);
    assert.equal(snap(0.12, 0.05), 0.1);
  });
});

describe("handleNumberArrowKey", () => {
  it("handles arrow keys and ignores others", () => {
    let prevented = 0;
    let stopped = 0;
    const e = {
      key: "ArrowUp",
      shiftKey: false,
      preventDefault: () => {
        prevented += 1;
      },
      stopPropagation: () => {
        stopped += 1;
      },
    };
    assert.equal(handleNumberArrowKey(e, { value: 10, step: 1 }), 11);
    assert.equal(prevented, 1);
    assert.equal(stopped, 1);
    assert.equal(
      handleNumberArrowKey({ ...e, key: "Enter" }, { value: 10, step: 1 }),
      null,
    );
  });
});
