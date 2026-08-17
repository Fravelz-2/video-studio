import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("toggleAppFullscreen", () => {
  it("requests fullscreen on the document element when nothing is fullscreen", async () => {
    const { toggleAppFullscreen } = await import("./toggle-app-fullscreen");
    let requested = false;
    const doc = {
      fullscreenElement: null,
      documentElement: {
        requestFullscreen: async () => {
          requested = true;
        },
      },
      exitFullscreen: async () => {
        throw new Error("should not exit");
      },
    } as unknown as Document;

    const result = await toggleAppFullscreen(doc);
    assert.equal(result, "entered");
    assert.equal(requested, true);
  });

  it("exits fullscreen when an element is already fullscreen", async () => {
    const { toggleAppFullscreen } = await import("./toggle-app-fullscreen");
    let exited = false;
    const doc = {
      fullscreenElement: {},
      documentElement: {
        requestFullscreen: async () => {
          throw new Error("should not enter");
        },
      },
      exitFullscreen: async () => {
        exited = true;
      },
    } as unknown as Document;

    const result = await toggleAppFullscreen(doc);
    assert.equal(result, "exited");
    assert.equal(exited, true);
  });

  it("returns failed when the Fullscreen API rejects", async () => {
    const { toggleAppFullscreen } = await import("./toggle-app-fullscreen");
    const doc = {
      fullscreenElement: null,
      documentElement: {
        requestFullscreen: async () => {
          throw new Error("denied");
        },
      },
      exitFullscreen: async () => {},
    } as unknown as Document;

    const result = await toggleAppFullscreen(doc);
    assert.equal(result, "failed");
  });
});
