import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("isBlockingSaveStatus", () => {
  it("blocks dirty, error, and saving", async () => {
    const { isBlockingSaveStatus } = await import("./unsaved-leave");
    assert.equal(isBlockingSaveStatus("dirty"), true);
    assert.equal(isBlockingSaveStatus("error"), true);
    assert.equal(isBlockingSaveStatus("saving"), true);
    assert.equal(isBlockingSaveStatus("idle"), false);
    assert.equal(isBlockingSaveStatus("saved"), false);
  });
});

describe("destinationLeavesSession", () => {
  const origin = "http://localhost:3000";

  it("allows same edit project with different module query", async () => {
    const { destinationLeavesSession } = await import("./unsaved-leave");
    assert.equal(
      destinationLeavesSession("/edit/abc?module=ia", {
        currentPathname: "/edit/abc",
        routeProjectId: "abc",
        storeProjectId: "abc",
        origin,
      }),
      false,
    );
  });

  it("blocks home from an edit session", async () => {
    const { destinationLeavesSession } = await import("./unsaved-leave");
    assert.equal(
      destinationLeavesSession("/", {
        currentPathname: "/edit/abc",
        routeProjectId: "abc",
        storeProjectId: "abc",
        origin,
      }),
      true,
    );
  });

  it("blocks switching to another project", async () => {
    const { destinationLeavesSession } = await import("./unsaved-leave");
    assert.equal(
      destinationLeavesSession("/edit/other", {
        currentPathname: "/edit/abc",
        routeProjectId: "abc",
        storeProjectId: "abc",
        origin,
      }),
      true,
    );
  });

  it("allows draft persist navigation to the new edit URL", async () => {
    const { destinationLeavesSession } = await import("./unsaved-leave");
    assert.equal(
      destinationLeavesSession("/edit/new-id", {
        currentPathname: "/",
        storeProjectId: "new-id",
        origin,
      }),
      false,
    );
  });

  it("blocks opening a different project from a dirty draft home", async () => {
    const { destinationLeavesSession } = await import("./unsaved-leave");
    assert.equal(
      destinationLeavesSession("/edit/other", {
        currentPathname: "/",
        storeProjectId: "draft-id",
        origin,
      }),
      true,
    );
  });

  it("ignores hash-only hrefs", async () => {
    const { destinationLeavesSession } = await import("./unsaved-leave");
    assert.equal(
      destinationLeavesSession("#section", {
        currentPathname: "/edit/abc",
        routeProjectId: "abc",
        origin,
      }),
      false,
    );
  });
});
