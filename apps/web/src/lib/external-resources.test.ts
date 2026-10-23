import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXTERNAL_RESOURCES,
  filterExternalResources,
} from "./external-resources";

describe("filterExternalResources", () => {
  it("returns all when query empty", () => {
    assert.equal(
      filterExternalResources(EXTERNAL_RESOURCES, "").length,
      EXTERNAL_RESOURCES.length,
    );
  });

  it("matches swishy by name", () => {
    const hits = filterExternalResources(EXTERNAL_RESOURCES, "swishy");
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.id, "swishy");
  });

  it("matches originkit by tag", () => {
    const hits = filterExternalResources(EXTERNAL_RESOURCES, "react");
    assert.ok(hits.some((h) => h.id === "originkit"));
  });
});
