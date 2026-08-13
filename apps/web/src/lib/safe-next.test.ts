import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeRelativeNext } from "./safe-next";

describe("safeRelativeNext", () => {
  it("defaults empty to /", () => {
    assert.equal(safeRelativeNext(null), "/");
    assert.equal(safeRelativeNext(""), "/");
  });

  it("keeps same-origin relative paths", () => {
    assert.equal(safeRelativeNext("/projects"), "/projects");
    assert.equal(safeRelativeNext("/p/abc?module=medios"), "/p/abc?module=medios");
  });

  it("rejects protocol-relative and absolute URLs", () => {
    assert.equal(safeRelativeNext("//evil.test/phish"), "/");
    assert.equal(safeRelativeNext("https://evil.test/"), "/");
    assert.equal(safeRelativeNext("\\evil"), "/");
  });
});
