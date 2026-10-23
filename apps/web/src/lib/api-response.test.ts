import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UnsafeStoragePathError } from "@video-studio/db";

describe("publicErrorMessage", () => {
  it("redacts path-like messages", async () => {
    const { publicErrorMessage } = await import("./api-response");
    assert.equal(
      publicErrorMessage(new Error("ENOENT: /tmp/secret/file"), "fallback"),
      "fallback",
    );
  });

  it("keeps short safe messages", async () => {
    const { publicErrorMessage } = await import("./api-response");
    assert.equal(
      publicErrorMessage(new Error("ffmpeg exit 1"), "fallback"),
      "ffmpeg exit 1",
    );
  });

  it("does not leak storage escape paths", async () => {
    const { publicErrorMessage } = await import("./api-response");
    assert.equal(
      publicErrorMessage(
        new UnsafeStoragePathError("path escapes storage: /home/secret"),
        "fallback",
      ),
      "invalid path",
    );
  });
});
