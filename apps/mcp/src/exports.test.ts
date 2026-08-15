import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAllowedExportName } from "./exports";

describe("isAllowedExportName", () => {
  it("allows talking-head pack files", () => {
    for (const name of [
      "output.mp4",
      "captions.srt",
      "copy.json",
      "cover.jpg",
      "clips.zip",
      "script.json",
    ]) {
      assert.equal(isAllowedExportName(name), true, name);
    }
  });

  it("allows clip-N artifacts", () => {
    assert.equal(isAllowedExportName("clip-1.mp4"), true);
    assert.equal(isAllowedExportName("clip-12.srt"), true);
    assert.equal(isAllowedExportName("clip-3.jpg"), true);
    assert.equal(isAllowedExportName("clip-4.json"), true);
  });

  it("rejects path traversal and unknown names", () => {
    assert.equal(isAllowedExportName("../etc/passwd"), false);
    assert.equal(isAllowedExportName("output.mp4.bak"), false);
    assert.equal(isAllowedExportName("clip-0.mp4"), false);
    assert.equal(isAllowedExportName("clip-101.mp4"), false);
  });
});
