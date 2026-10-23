import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TIMELINE_PREVIEW_MAX_POLLS,
  decideTimelinePreviewPoll,
} from "./timeline-preview-poll";

describe("decideTimelinePreviewPoll", () => {
  it("stops as ready when status is ready", () => {
    const d = decideTimelinePreviewPoll({
      status: "ready",
      enqueueStarted: false,
      attempt: 1,
      maxAttempts: TIMELINE_PREVIEW_MAX_POLLS,
    });
    assert.equal(d.type, "ready");
  });

  it("asks to enqueue once when missing", () => {
    const d = decideTimelinePreviewPoll({
      status: "missing",
      enqueueStarted: false,
      attempt: 1,
      maxAttempts: TIMELINE_PREVIEW_MAX_POLLS,
    });
    assert.equal(d.type, "enqueue");
  });

  it("asks to enqueue once when pending and not yet enqueued", () => {
    const d = decideTimelinePreviewPoll({
      status: "pending",
      enqueueStarted: false,
      attempt: 1,
      maxAttempts: TIMELINE_PREVIEW_MAX_POLLS,
    });
    assert.equal(d.type, "enqueue");
  });

  it("keeps pending while under the attempt budget", () => {
    const d = decideTimelinePreviewPoll({
      status: "pending",
      enqueueStarted: true,
      attempt: 3,
      maxAttempts: 24,
    });
    assert.equal(d.type, "pending");
  });

  it("gives up after max attempts without ready", () => {
    const d = decideTimelinePreviewPoll({
      status: "pending",
      enqueueStarted: true,
      attempt: 24,
      maxAttempts: 24,
    });
    assert.equal(d.type, "give_up");
  });

  it("gives up on missing after enqueue already started when budget exhausted", () => {
    const d = decideTimelinePreviewPoll({
      status: "missing",
      enqueueStarted: true,
      attempt: 24,
      maxAttempts: 24,
    });
    assert.equal(d.type, "give_up");
  });
});
