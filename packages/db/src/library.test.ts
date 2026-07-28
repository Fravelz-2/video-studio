import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LIBRARY_SECTIONS,
  parseLibraryRelPath,
  sectionIdForCategory,
  subcategoryDisplayLabel,
} from "./library";

describe("parseLibraryRelPath", () => {
  it("parses category + subcategory for nested SFX", () => {
    const r = parseLibraryRelPath("Efectos de Sonidos/click/Click 01.mp3");
    assert.equal(r.category, "Efectos de Sonidos");
    assert.equal(r.subcategory, "click");
    assert.equal(r.name, "Click 01.mp3");
  });

  it("returns null subcategory for files at category root", () => {
    const r = parseLibraryRelPath("Fondos/Topographic background.mp4");
    assert.equal(r.category, "Fondos");
    assert.equal(r.subcategory, null);
    assert.equal(r.name, "Topographic background.mp4");
  });

  it("parses overlays pack subcategory", () => {
    const r = parseLibraryRelPath(
      "Plantillas/Pack de Overlays ByM7w7M/Fire Overlays #2.mp4",
    );
    assert.equal(r.category, "Plantillas");
    assert.equal(r.subcategory, "Pack de Overlays ByM7w7M");
  });

  it("parses green screen flat files", () => {
    const r = parseLibraryRelPath(
      "Pantalla verde/Minecraft Explosion.mp4",
    );
    assert.equal(r.category, "Pantalla verde");
    assert.equal(r.subcategory, null);
  });

  it("normalizes backslashes", () => {
    const r = parseLibraryRelPath("Efectos de Sonidos\\Swipe\\Whoosh_01.wav");
    assert.equal(r.category, "Efectos de Sonidos");
    assert.equal(r.subcategory, "Swipe");
  });
});

describe("subcategoryDisplayLabel", () => {
  it("maps known aliases", () => {
    assert.equal(subcategoryDisplayLabel("click"), "Click");
    assert.equal(subcategoryDisplayLabel("typing_"), "Typing");
    assert.equal(subcategoryDisplayLabel("pop"), "Pop");
  });

  it("title-cases other folder names", () => {
    assert.equal(subcategoryDisplayLabel("Camera Flash"), "Camera Flash");
    assert.equal(subcategoryDisplayLabel("Fondos en vertical"), "Fondos En Vertical");
  });
});

describe("sectionIdForCategory", () => {
  it("maps known top-level folders to CapCut sections", () => {
    assert.equal(sectionIdForCategory("Efectos de Sonidos"), "audio");
    assert.equal(sectionIdForCategory("Fondos"), "fondos");
    assert.equal(sectionIdForCategory("Plantillas"), "overlays");
    assert.equal(sectionIdForCategory("Pantalla verde"), "green");
  });

  it("returns null for unknown categories", () => {
    assert.equal(sectionIdForCategory("otros"), null);
  });

  it("LIBRARY_SECTIONS covers the four expected folders", () => {
    assert.deepEqual(
      LIBRARY_SECTIONS.map((s) => s.category),
      [
        "Efectos de Sonidos",
        "Fondos",
        "Plantillas",
        "Pantalla verde",
      ],
    );
  });
});
