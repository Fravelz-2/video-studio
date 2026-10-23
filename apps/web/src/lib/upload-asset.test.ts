import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldUseDirectR2Upload } from "./upload-asset-mode";

describe("shouldUseDirectR2Upload", () => {
  it("never uses direct R2 (local-only user media)", () => {
    assert.equal(shouldUseDirectR2Upload("r2"), false);
    assert.equal(shouldUseDirectR2Upload("local"), false);
    assert.equal(shouldUseDirectR2Upload(undefined), false);
  });
});
