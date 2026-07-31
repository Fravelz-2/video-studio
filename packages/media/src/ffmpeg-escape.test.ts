import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  drawtextFilterFromFile,
  escapeFilterPath,
  sanitizeDrawtextContent,
  writeDrawtextFile,
} from "./ffmpeg-escape";

describe("sanitizeDrawtextContent", () => {
  it("strips null and control chars", () => {
    assert.equal(sanitizeDrawtextContent("hi\u0000there\u0007"), "hithere");
  });

  it("keeps quotes colons percent newlines safely in file content", () => {
    const s = sanitizeDrawtextContent("say: '100%' \\\nmore");
    assert.match(s, /:/);
    assert.match(s, /%/);
  });
});

describe("escapeFilterPath", () => {
  it("escapes backslash and colon", () => {
    assert.equal(escapeFilterPath("/tmp/a:b.txt"), "/tmp/a\\:b.txt");
    assert.equal(escapeFilterPath("C:\\tmp\\x"), "C\\:\\\\tmp\\\\x");
  });
});

describe("subtitlesFilter", () => {
  it("builds unquoted subtitles= with escaped path", async () => {
    const { subtitlesFilter } = await import("./ffmpeg-escape");
    assert.equal(
      subtitlesFilter("/tmp/cap:tions.srt"),
      "subtitles=/tmp/cap\\:tions.srt",
    );
  });
});

describe("writeDrawtextFile + filter", () => {
  it("writes file and builds textfile filter", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "drawtext-"));
    try {
      const file = await writeDrawtextFile(dir, "hello:world'%\n", "t.txt");
      const body = await readFile(file, "utf8");
      assert.match(body, /hello/);
      const vf = drawtextFilterFromFile(file);
      assert.match(vf, /^drawtext=textfile=/);
      assert.doesNotMatch(vf, /text='/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
