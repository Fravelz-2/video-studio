import assert from "node:assert/strict";
import { describe, it } from "node:test";

describe("STUDIO_VIEW_MENU", () => {
  it("lists Ver items in screenshot order plus fullscreen", async () => {
    const { STUDIO_VIEW_MENU } = await import("./studio-view-menu");
    assert.deepEqual(
      STUDIO_VIEW_MENU.items.map((item) => item.id),
      ["automate", "inspector", "panels", "fullscreen"],
    );
    assert.deepEqual(
      STUDIO_VIEW_MENU.items.map((item) => item.label),
      ["Automatizar", "Inspector", "Paneles", "Pantalla completa"],
    );
  });

  it("does not suffix fullscreen with (app)", async () => {
    const { STUDIO_VIEW_MENU } = await import("./studio-view-menu");
    const fullscreen = STUDIO_VIEW_MENU.items.find((i) => i.id === "fullscreen");
    assert.equal(fullscreen?.label, "Pantalla completa");
    assert.ok(!fullscreen?.label.includes("(app)"));
    assert.equal(fullscreen?.shortcut, "F11");
  });

  it("exposes panel toggles under Paneles", async () => {
    const { STUDIO_VIEW_MENU } = await import("./studio-view-menu");
    assert.deepEqual(
      STUDIO_VIEW_MENU.panels.map((p) => p.id),
      ["catalog", "inspector", "timeline"],
    );
    assert.deepEqual(
      STUDIO_VIEW_MENU.panels.map((p) => p.label),
      ["Catálogo", "Inspector", "Timeline"],
    );
  });
});
