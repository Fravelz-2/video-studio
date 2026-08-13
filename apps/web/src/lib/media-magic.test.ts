import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimUploadMeta } from "./media-magic";

describe("claimUploadMeta", () => {
  it("accepts mp4 by extension", () => {
    const meta = claimUploadMeta("clip.mp4", "application/octet-stream");
    assert.ok(meta);
    assert.equal(meta.kind, "video");
    assert.equal(meta.ext, ".mp4");
  });

  it("rejects executables", () => {
    assert.equal(claimUploadMeta("payload.exe", "application/x-msdownload"), null);
    assert.equal(claimUploadMeta("note.bin", "application/octet-stream"), null);
  });
});
