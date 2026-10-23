import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shortcutSections } from "./shortcuts-help";

describe("shortcutSections", () => {
  it("documents F11 as app fullscreen under Archivo y UI", () => {
    const ui = shortcutSections.find((s) => s.title === "Archivo y UI");
    assert.ok(ui, "missing Archivo y UI section");
    const row = ui.rows.find((r) => r.keys === "F11");
    assert.ok(row, "missing F11 row");
    assert.equal(row.desc, "Pantalla completa");
  });
});
