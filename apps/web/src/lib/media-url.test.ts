import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

describe("exportApiUrl", () => {
  const prev = process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY;

  afterEach(() => {
    if (prev === undefined) delete process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY = prev;
  });

  it("builds /api/exports path with studio token when publishable key is set", async () => {
    process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY = "test-token";
    const { exportApiUrl } = await import("./media-url");
    const url = exportApiUrl("job_abc", "output.mp4");
    assert.equal(url, "/api/exports/job_abc/output.mp4?token=test-token");
  });

  it("rejects path traversal in export name", async () => {
    process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY = "test-token";
    const { exportApiUrl } = await import("./media-url");
    assert.throws(() => exportApiUrl("job_abc", "../secret"), /invalid/);
  });
});
