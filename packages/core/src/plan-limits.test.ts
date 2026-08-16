import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FREE_STORAGE_BYTES,
  PRO_MAX_UPLOAD_BYTES,
  PRO_STORAGE_BYTES,
  assertDurationWithinPlan,
  assertProjectCountWithinPlan,
  assertQueuedJobsWithinPlan,
  assertStorageFits,
  getPlanLimits,
  normalizePlan,
} from "./plan-limits";

describe("normalizePlan", () => {
  it("defaults unknown to free", () => {
    assert.equal(normalizePlan(undefined), "free");
    assert.equal(normalizePlan(null), "free");
    assert.equal(normalizePlan("gratis"), "free");
    assert.equal(normalizePlan("PRO"), "pro");
    assert.equal(normalizePlan("pro"), "pro");
  });
});

describe("getPlanLimits", () => {
  it("returns free balanced caps", () => {
    const l = getPlanLimits("free");
    assert.equal(l.plan, "free");
    assert.equal(l.storageBytes, FREE_STORAGE_BYTES);
    assert.equal(l.maxProjects, 8);
    assert.equal(l.concurrentRenders, 1);
    assert.equal(l.maxQueuedJobs, 3);
    assert.equal(l.maxSourceDurationSec, 20 * 60);
    assert.equal(l.maxUploadBytes, 500 * 1024 * 1024);
  });

  it("returns pro balanced caps", () => {
    const l = getPlanLimits("pro");
    assert.equal(l.plan, "pro");
    assert.equal(l.storageBytes, PRO_STORAGE_BYTES);
    assert.equal(l.maxProjects, null);
    assert.equal(l.concurrentRenders, 3);
    assert.equal(l.maxQueuedJobs, 20);
    assert.equal(l.maxSourceDurationSec, 4 * 3600);
    assert.equal(l.maxUploadBytes, PRO_MAX_UPLOAD_BYTES);
  });
});

describe("assertStorageFits", () => {
  it("allows under quota", () => {
    const l = getPlanLimits("free");
    const gib = BigInt(1024) ** BigInt(3);
    const r = assertStorageFits(BigInt(10) * gib, BigInt(1) * gib, l);
    assert.equal(r.ok, true);
  });

  it("blocks when used + incoming exceeds cap", () => {
    const l = getPlanLimits("free");
    const r = assertStorageFits(FREE_STORAGE_BYTES, BigInt(1), l);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.code, "plan_limit");
      assert.equal(r.limit, "storage");
    }
  });
});

describe("assertProjectCountWithinPlan", () => {
  it("blocks free at 8", () => {
    const r = assertProjectCountWithinPlan(8, getPlanLimits("free"));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.limit, "projects");
  });

  it("allows pro unlimited", () => {
    const r = assertProjectCountWithinPlan(10_000, getPlanLimits("pro"));
    assert.equal(r.ok, true);
  });
});

describe("assertQueuedJobsWithinPlan", () => {
  it("blocks free at 3 queued+running", () => {
    const r = assertQueuedJobsWithinPlan(3, getPlanLimits("free"));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.limit, "concurrency");
  });

  it("allows pro up to 19 then blocks at 20", () => {
    assert.equal(assertQueuedJobsWithinPlan(19, getPlanLimits("pro")).ok, true);
    const r = assertQueuedJobsWithinPlan(20, getPlanLimits("pro"));
    assert.equal(r.ok, false);
  });
});

describe("assertDurationWithinPlan", () => {
  it("blocks free over 20 min", () => {
    const r = assertDurationWithinPlan(20 * 60 + 1, getPlanLimits("free"));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.limit, "duration");
  });

  it("allows pro up to 4 h", () => {
    const r = assertDurationWithinPlan(4 * 3600, getPlanLimits("pro"));
    assert.equal(r.ok, true);
  });
});
