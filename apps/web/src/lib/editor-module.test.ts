import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("resolveEditorModuleParam", () => {
  it("accepts last-mile module ids", async () => {
    const { resolveEditorModuleParam } = await import("./editor-module");
    assert.equal(resolveEditorModuleParam("ia"), "ia");
    assert.equal(resolveEditorModuleParam("texto"), "texto");
    assert.equal(resolveEditorModuleParam("medios"), "medios");
  });

  it("maps Subs / captions aliases to texto", async () => {
    const { resolveEditorModuleParam } = await import("./editor-module");
    assert.equal(resolveEditorModuleParam("subs"), "texto");
    assert.equal(resolveEditorModuleParam("captions"), "texto");
    assert.equal(resolveEditorModuleParam("Subtitles"), "texto");
  });

  it("maps AI aliases to ia", async () => {
    const { resolveEditorModuleParam } = await import("./editor-module");
    assert.equal(resolveEditorModuleParam("ai"), "ia");
    assert.equal(resolveEditorModuleParam("automate"), "ia");
  });

  it("rejects unknown modules", async () => {
    const { resolveEditorModuleParam } = await import("./editor-module");
    assert.equal(resolveEditorModuleParam("mockups"), null);
    assert.equal(resolveEditorModuleParam(""), null);
    assert.equal(resolveEditorModuleParam(null), null);
  });
});

describe("editorPathWithModule", () => {
  it("omits query when module is missing or invalid", async () => {
    const { editorPathWithModule } = await import("./editor-module");
    assert.equal(editorPathWithModule("p1"), "/edit/p1");
    assert.equal(editorPathWithModule("p1", "mockups"), "/edit/p1");
  });

  it("appends resolved module query", async () => {
    const { editorPathWithModule } = await import("./editor-module");
    assert.equal(editorPathWithModule("p1", "ia"), "/edit/p1?module=ia");
    assert.equal(editorPathWithModule("p1", "subs"), "/edit/p1?module=texto");
  });
});
