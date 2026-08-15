import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AUTOSAVE_DEBOUNCE_MS,
  AUTOSAVE_DEBOUNCE_SOFT_MS,
  JOB_POLL_BASE_MS,
  autosaveDebounceMs,
  meCacheTtlMs,
  nextJobPollMs,
  statusBarPollMs,
} from "./job-poll";

describe("nextJobPollMs", () => {
  it("stays at 1.2s when softDb is off", () => {
    assert.equal(nextJobPollMs(0, false), JOB_POLL_BASE_MS);
    assert.equal(nextJobPollMs(99, false), JOB_POLL_BASE_MS);
  });

  it("backs off when softDb is on", () => {
    assert.equal(nextJobPollMs(0, true), 1200);
    assert.equal(nextJobPollMs(1, true), 2000);
    assert.equal(nextJobPollMs(2, true), 3000);
    assert.equal(nextJobPollMs(3, true), 5000);
    assert.equal(nextJobPollMs(10, true), 5000);
  });
});

describe("autosaveDebounceMs", () => {
  it("uses soft debounce when softDb", () => {
    assert.equal(autosaveDebounceMs(false), AUTOSAVE_DEBOUNCE_MS);
    assert.equal(autosaveDebounceMs(true), AUTOSAVE_DEBOUNCE_SOFT_MS);
  });
});

describe("statusBarPollMs / meCacheTtlMs", () => {
  it("doubles intervals under softDb", () => {
    assert.equal(statusBarPollMs(false), 30_000);
    assert.equal(statusBarPollMs(true), 60_000);
    assert.equal(meCacheTtlMs(false), 60_000);
    assert.equal(meCacheTtlMs(true), 120_000);
  });
});
