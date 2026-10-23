import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isJobStale } from "./job-stale";

describe("isJobStale", () => {
  const staleMs = 2 * 60 * 60 * 1000;

  it("does not reclaim a freshly started running job", () => {
    const now = Date.now();
    assert.equal(isJobStale(new Date(now - 60_000), now, staleMs), false);
  });

  it("reclaims a running job older than the stale window", () => {
    const now = Date.now();
    assert.equal(
      isJobStale(new Date(now - staleMs - 1), now, staleMs),
      true,
    );
  });

  it("does not reclaim running jobs with no startedAt", () => {
    assert.equal(isJobStale(null, Date.now(), staleMs), false);
  });
});
