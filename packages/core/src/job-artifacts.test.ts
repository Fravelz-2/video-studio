import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { artifactsFromCompletedSteps } from "./job-artifacts";

describe("artifactsFromCompletedSteps", () => {
  it("collects only completed step artifacts", () => {
    const arts = artifactsFromCompletedSteps([
      {
        status: "completed",
        resultJson: JSON.stringify({
          artifacts: [{ kind: "video", path: "exports/a.mp4", label: "cut" }],
        }),
      },
      {
        status: "failed",
        resultJson: JSON.stringify({
          artifacts: [{ kind: "srt", path: "exports/bad.srt", label: "captions" }],
        }),
      },
      { status: "completed", resultJson: null },
    ]);
    assert.deepEqual(arts, [
      { kind: "video", path: "exports/a.mp4", label: "cut" },
    ]);
  });

  it("ignores corrupt json", () => {
    assert.deepEqual(
      artifactsFromCompletedSteps([{ status: "completed", resultJson: "{" }]),
      [],
    );
  });
});
