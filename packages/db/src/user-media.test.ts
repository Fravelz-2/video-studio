import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { userExportKey, userUploadKey } from "./user-media";

describe("user media keys", () => {
  it("builds upload key per user/asset", () => {
    assert.equal(
      userUploadKey("user-1", "asset_abc123", ".mp4"),
      "user-1/uploads/asset_abc123/source.mp4",
    );
  });

  it("normalizes extension without dot", () => {
    assert.equal(
      userUploadKey("u", "a12345678", "mov"),
      "u/uploads/a12345678/source.mov",
    );
  });

  it("builds export key", () => {
    assert.equal(
      userExportKey("u", "job_abc123", "output.mp4"),
      "u/exports/job_abc123/output.mp4",
    );
  });

  it("rejects traversal in export name", () => {
    assert.throws(() => userExportKey("u", "job_abc123", "../secret"), /unsafe/);
  });
});
