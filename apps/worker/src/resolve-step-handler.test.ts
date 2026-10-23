import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveStepHandler } from "./resolve-step-handler";

describe("resolveStepHandler", () => {
  it("returns the registered handler", () => {
    const handler = async () => ({ project: {} as never });
    const got = resolveStepHandler("probe", { probe: handler });
    assert.equal(got, handler);
  });

  it("throws for unknown steps instead of skipping", () => {
    assert.throws(
      () => resolveStepHandler("not-a-real-step", {}),
      /not-a-real-step.*not implemented/i,
    );
  });
});
