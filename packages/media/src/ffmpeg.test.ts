import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CommandAbortedError, runCommand } from "./ffmpeg";

describe("runCommand abort", () => {
  it("kills a long child when AbortSignal fires", async () => {
    const ac = new AbortController();
    const started = Date.now();
    const pending = runCommand("sleep", ["30"], {
      signal: ac.signal,
      timeoutMs: 60_000,
    });
    setTimeout(() => ac.abort(), 200);
    await assert.rejects(pending, (err: unknown) => {
      assert.ok(err instanceof CommandAbortedError);
      assert.equal(err.reason, "signal");
      return true;
    });
    assert.ok(Date.now() - started < 8_000);
  });

  it("kills a long child when shouldAbort returns true", async () => {
    const started = Date.now();
    const pending = runCommand("sleep", ["30"], {
      timeoutMs: 60_000,
      shouldAbort: async () => Date.now() - started > 150,
    });
    await assert.rejects(pending, (err: unknown) => {
      assert.ok(err instanceof CommandAbortedError);
      assert.equal(err.reason, "cancelled");
      return true;
    });
    assert.ok(Date.now() - started < 10_000);
  });
});
