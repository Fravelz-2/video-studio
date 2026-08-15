import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldUseDirectR2Upload } from "./upload-asset-mode";

describe("shouldUseDirectR2Upload", () => {
  it("uses R2 when env-status says r2", () => {
    assert.equal(shouldUseDirectR2Upload("r2"), true);
  });

  it("uses multipart when local", () => {
    assert.equal(shouldUseDirectR2Upload("local"), false);
    assert.equal(shouldUseDirectR2Upload(undefined), false);
  });
});
