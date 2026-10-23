import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadStudioConfig } from "./config";

describe("loadStudioConfig", () => {
  it("throws when STUDIO_API_TOKEN is missing", () => {
    assert.throws(() => loadStudioConfig({}), /STUDIO_API_TOKEN is required/);
  });

  it("defaults base URL to local studio and trims token", () => {
    const cfg = loadStudioConfig({ STUDIO_API_TOKEN: "  tok  " });
    assert.equal(cfg.token, "tok");
    assert.equal(cfg.baseUrl, "http://127.0.0.1:3000");
  });

  it("strips trailing slash from STUDIO_BASE_URL", () => {
    const cfg = loadStudioConfig({
      STUDIO_API_TOKEN: "tok",
      STUDIO_BASE_URL: "http://127.0.0.1:3010/",
    });
    assert.equal(cfg.baseUrl, "http://127.0.0.1:3010");
  });
});
