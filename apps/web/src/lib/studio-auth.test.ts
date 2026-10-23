import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { assertStudioAuth } from "./studio-auth";

describe("assertStudioAuth", () => {
  const prev = process.env.STUDIO_API_TOKEN;
  afterEach(() => {
    if (prev === undefined) delete process.env.STUDIO_API_TOKEN;
    else process.env.STUDIO_API_TOKEN = prev;
  });

  it("503 when token missing", () => {
    delete process.env.STUDIO_API_TOKEN;
    const r = assertStudioAuth(new Request("http://local/api/projects"));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.status, 503);
  });

  it("401 when wrong bearer", () => {
    process.env.STUDIO_API_TOKEN = "secret";
    const r = assertStudioAuth(
      new Request("http://local/api/projects", {
        headers: { Authorization: "Bearer nope" },
      }),
    );
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.status, 401);
  });

  it("ok with bearer", () => {
    process.env.STUDIO_API_TOKEN = "secret";
    const r = assertStudioAuth(
      new Request("http://local/api/projects", {
        headers: { Authorization: "Bearer secret" },
      }),
    );
    assert.equal(r.ok, true);
  });
});
