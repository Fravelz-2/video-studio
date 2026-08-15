import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isCloudParityEnv,
  isRemoteDatabaseUrl,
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
