import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isCloudParityEnv,
  isRemoteDatabaseUrl,
  isSoftDbEnv,
} from "./database-url";

describe("isRemoteDatabaseUrl", () => {
  it("treats loopback as local", () => {
    assert.equal(
      isRemoteDatabaseUrl(
        "postgresql://studio:studio@127.0.0.1:5432/video_studio",
      ),
      false,
    );
    assert.equal(
      isRemoteDatabaseUrl(
        "postgresql://studio:studio@localhost:5432/video_studio",
      ),
      false,
    );
  });

  it("treats supabase / remote hosts as remote", () => {
    assert.equal(
      isRemoteDatabaseUrl(
        "postgresql://postgres.abc:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
      ),
      true,
    );
    assert.equal(
      isRemoteDatabaseUrl(
        "postgresql://u:p@db.example.com:5432/app",
      ),
      true,
    );
  });

  it("returns false for empty", () => {
    assert.equal(isRemoteDatabaseUrl(""), false);
    assert.equal(isRemoteDatabaseUrl(undefined), false);
  });
});

describe("isCloudParityEnv", () => {
  it("requires r2 media + remote db", () => {
    assert.equal(
      isCloudParityEnv({
        MEDIA_BACKEND: "r2",
        DATABASE_URL:
          "postgresql://u:p@aws-0.pooler.supabase.com:6543/postgres",
      } as NodeJS.ProcessEnv),
      true,
    );
    assert.equal(
      isCloudParityEnv({
        MEDIA_BACKEND: "local",
        DATABASE_URL:
          "postgresql://u:p@aws-0.pooler.supabase.com:6543/postgres",
      } as NodeJS.ProcessEnv),
      false,
    );
    assert.equal(
      isCloudParityEnv({
        MEDIA_BACKEND: "r2",
        DATABASE_URL: "postgresql://studio:studio@127.0.0.1:5432/video_studio",
      } as NodeJS.ProcessEnv),
      false,
    );
  });
});

describe("isSoftDbEnv", () => {
  const remoteR2 = {
    MEDIA_BACKEND: "r2",
    DATABASE_URL:
      "postgresql://u:p@aws-0.pooler.supabase.com:6543/postgres",
  } as NodeJS.ProcessEnv;

  it("follows cloud parity by default", () => {
    assert.equal(isSoftDbEnv(remoteR2), true);
    assert.equal(
      isSoftDbEnv({
        MEDIA_BACKEND: "local",
        DATABASE_URL: "postgresql://studio:studio@127.0.0.1:5432/x",
      } as NodeJS.ProcessEnv),
      false,
    );
  });

  it("SOFT_DB=0 forces off", () => {
    assert.equal(isSoftDbEnv({ ...remoteR2, SOFT_DB: "0" }), false);
  });

  it("SOFT_DB=1 forces on", () => {
    assert.equal(
      isSoftDbEnv({
        MEDIA_BACKEND: "local",
        DATABASE_URL: "postgresql://studio:studio@127.0.0.1:5432/x",
        SOFT_DB: "1",
      } as NodeJS.ProcessEnv),
      true,
    );
  });
});
