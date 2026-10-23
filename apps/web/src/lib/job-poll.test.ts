import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AUTOSAVE_DEBOUNCE_MS,
  JOB_POLL_BASE_MS,
  STATUSBAR_POLL_MS,
} from "./job-poll";

describe("job-poll constants", () => {
  it("exposes stable local intervals", () => {
    assert.equal(JOB_POLL_BASE_MS, 1200);
    assert.equal(AUTOSAVE_DEBOUNCE_MS, 800);
    assert.equal(STATUSBAR_POLL_MS, 30_000);
  });
});
