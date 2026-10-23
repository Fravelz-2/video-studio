import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  REPO_ROOT,
  defaultDbFilePath,
  resolveDatabaseFilePath,
  stalePrismaCliDbPath,
} from "./paths";

describe("resolveDatabaseFilePath", () => {
  it("defaults to repo-root storage/dev.db", () => {
    assert.equal(resolveDatabaseFilePath(""), defaultDbFilePath());
    assert.equal(
      defaultDbFilePath(),
      path.join(REPO_ROOT, "storage", "dev.db"),
    );
  });

  it("resolves relative file: URLs against REPO_ROOT", () => {
    const resolved = resolveDatabaseFilePath("file:./storage/dev.db");
    assert.equal(resolved, path.join(REPO_ROOT, "storage", "dev.db"));
  });

  it("keeps absolute file: paths", () => {
    const abs = "/tmp/custom-studio.db";
    assert.equal(resolveDatabaseFilePath(`file:${abs}`), abs);
  });

  it("strips query params from file: URLs", () => {
    const resolved = resolveDatabaseFilePath(
      "file:./storage/dev.db?connection_limit=1",
    );
    assert.equal(resolved, path.join(REPO_ROOT, "storage", "dev.db"));
  });
});

describe("stalePrismaCliDbPath", () => {
  it("points at prisma/storage/dev.db under REPO_ROOT", () => {
    assert.equal(
      stalePrismaCliDbPath(),
      path.join(REPO_ROOT, "prisma", "storage", "dev.db"),
    );
  });
});
