import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  PRINCIPAL_CACHE_TTL_MS,
  clearPrincipalCache,
  peekPrincipalCache,
  principalCacheMatches,
  putPrincipalCache,
} from "./principal-cache";

describe("principalCacheMatches", () => {
  it("matches same email and ignores empty displayName", () => {
    assert.equal(
      principalCacheMatches(
        { id: "u1", email: "a@b.co", displayName: "Ada", plan: "free" },
        { email: "a@b.co", displayName: "" },
      ),
      true,
    );
  });

  it("rejects email mismatch", () => {
    assert.equal(
      principalCacheMatches(
        { id: "u1", email: "a@b.co", displayName: "Ada", plan: "free" },
        { email: "other@b.co", displayName: "" },
      ),
      false,
    );
  });

  it("rejects displayName change when provided", () => {
    assert.equal(
      principalCacheMatches(
        { id: "u1", email: "a@b.co", displayName: "Ada", plan: "free" },
        { email: "a@b.co", displayName: "Bob" },
      ),
      false,
    );
  });
});

describe("principal cache TTL", () => {
  beforeEach(() => clearPrincipalCache());

  it("returns hit within TTL and miss after", () => {
    const row = {
      id: "u1",
      email: "a@b.co",
      displayName: "Ada",
      plan: "pro",
    };
    const t0 = 1_000_000;
    putPrincipalCache(row, t0);
    assert.deepEqual(peekPrincipalCache("u1", t0 + 1_000), row);
    assert.equal(
      peekPrincipalCache("u1", t0 + PRINCIPAL_CACHE_TTL_MS + 1),
      null,
    );
  });

  it("clearPrincipalCache removes one or all", () => {
    putPrincipalCache({
      id: "a",
      email: "a@x",
      displayName: "",
      plan: "free",
    });
    putPrincipalCache({
      id: "b",
      email: "b@x",
      displayName: "",
      plan: "free",
    });
    clearPrincipalCache("a");
    assert.equal(peekPrincipalCache("a"), null);
    assert.ok(peekPrincipalCache("b"));
    clearPrincipalCache();
    assert.equal(peekPrincipalCache("b"), null);
  });
});
