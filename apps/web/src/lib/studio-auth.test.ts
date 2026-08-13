import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

describe("query token allowlist", () => {
  it("allows GET media/exports/library only", async () => {
    const { isQueryTokenPath } = await import("./studio-auth");
    assert.equal(isQueryTokenPath("GET", "/api/media/asset_1"), true);
    assert.equal(isQueryTokenPath("GET", "/api/exports/job_1/output.mp4"), true);
    assert.equal(isQueryTokenPath("GET", "/api/library/file"), true);
    assert.equal(isQueryTokenPath("POST", "/api/media/asset_1"), false);
    assert.equal(isQueryTokenPath("GET", "/api/jobs"), false);
    assert.equal(isQueryTokenPath("DELETE", "/api/projects/abc"), false);
  });
});

describe("publishableKeyLeaksSecret", () => {
  const prevVercel = process.env.VERCEL_ENV;
  const prevPub = process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY;
  const prevSecret = process.env.STUDIO_API_TOKEN;

  afterEach(() => {
    if (prevVercel === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercel;
    if (prevPub === undefined) delete process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY = prevPub;
    if (prevSecret === undefined) delete process.env.STUDIO_API_TOKEN;
    else process.env.STUDIO_API_TOKEN = prevSecret;
  });

  it("is false outside Vercel production", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.STUDIO_API_TOKEN = "secret-token-value";
    process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY = "secret-token-value";
    const { publishableKeyLeaksSecret } = await import("./studio-auth");
    assert.equal(publishableKeyLeaksSecret(), false);
  });

  it("is true when production public key equals machine secret", async () => {
    process.env.VERCEL_ENV = "production";
    process.env.STUDIO_API_TOKEN = "secret-token-value";
    process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY = "secret-token-value";
    const { publishableKeyLeaksSecret } = await import("./studio-auth");
    assert.equal(publishableKeyLeaksSecret(), true);
  });
});
