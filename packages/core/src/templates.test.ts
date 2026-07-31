import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyTemplateVariables,
  scanTemplatePlaceholders,
  substitutePlaceholders,
  validateTemplateVariableValues,
  variablesForBindings,
  type TemplateBinding,
} from "./templates";
import type { Project } from "./types";
import { DEFAULT_STUDIO_EXTRAS } from "./studio-extras";

function baseProject(over: Partial<Project> = {}): Project {
  const now = new Date().toISOString();
  return {
    id: "p1",
    name: "T",
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [],
    assetIds: [],
    markers: [],
    studio: {
      ...DEFAULT_STUDIO_EXTRAS,
      canvasElements: [
        {
          id: "el1",
          type: "text",
          x: 0,
          y: 0,
          width: 400,
          height: 80,
          rotation: 0,
          opacity: 1,
          zIndex: 1,
          content: "Visita {{url}} — {{texto}}",
          fontSize: 48,
          fontFamily: "Inter",
          fontWeight: "bold",
          color: "#ffffff",
        },
      ],
    },
    createdAt: now,
    updatedAt: now,
    ...over,
  };
}

describe("templates", () => {
  it("scans {{url}} and {{texto}} in canvas text", () => {
    const bindings = scanTemplatePlaceholders(baseProject());
    assert.equal(bindings.length, 2);
    assert.ok(bindings.some((b) => b.variableKey === "url"));
    assert.ok(bindings.some((b) => b.variableKey === "texto"));
  });

  it("substitutes placeholders", () => {
    assert.equal(
      substitutePlaceholders("A {{url}} B", { url: "https://x.test" }),
      "A https://x.test B",
    );
  });

  it("applies url/texto to bound text content", () => {
    const bindings: TemplateBinding[] = [
      {
        variableKey: "url",
        target: { kind: "canvasTextContent", elementId: "el1" },
      },
      {
        variableKey: "texto",
        target: { kind: "canvasTextContent", elementId: "el1" },
      },
    ];
    const { project, warnings } = applyTemplateVariables(
      baseProject(),
      bindings,
      { url: "https://a.test", texto: "Hola" },
    );
    assert.equal(warnings.length, 0);
    const el = project.studio!.canvasElements.find((e) => e.id === "el1");
    assert.ok(el && el.type === "text");
    assert.equal(el.content, "Visita https://a.test — Hola");
  });

  it("applies color to canvas text and look background", () => {
    const p = baseProject();
    const bindings: TemplateBinding[] = [
      {
        variableKey: "color",
        target: { kind: "canvasTextColor", elementId: "el1" },
      },
      { variableKey: "color", target: { kind: "lookBackgroundColor" } },
    ];
    const { project } = applyTemplateVariables(p, bindings, {
      color: "#ff0000",
    });
    const el = project.studio!.canvasElements.find((e) => e.id === "el1");
    assert.ok(el && el.type === "text");
    assert.equal(el.color, "#ff0000");
    assert.equal(project.studio!.look.backgroundColor, "#ff0000");
  });

  it("skips missing targets with warning", () => {
    const bindings: TemplateBinding[] = [
      {
        variableKey: "url",
        target: { kind: "canvasTextContent", elementId: "missing" },
      },
    ];
    const { warnings } = applyTemplateVariables(baseProject(), bindings, {
      url: "https://x.test",
    });
    assert.equal(warnings.length, 1);
  });

  it("validates color hex", () => {
    assert.equal(validateTemplateVariableValues({ color: "red" }).ok, false);
    assert.equal(validateTemplateVariableValues({ color: "#abc" }).ok, true);
    assert.equal(validateTemplateVariableValues({ color: "#aabbcc" }).ok, true);
  });

  it("applies video to bound clip assetId", () => {
    const now = new Date().toISOString();
    const project = baseProject({
      tracks: [
        {
          id: "tv1",
          type: "video",
          name: "V1",
          muted: false,
          locked: false,
          hidden: false,
          clips: [
            {
              id: "c1",
              assetId: "old-video",
              start: 0,
              duration: 5,
              in: 0,
              out: 5,
              transform: {
                x: 0,
                y: 0,
                scaleX: 1,
                scaleY: 1,
                rotation: 0,
              },
              effects: [],
            },
          ],
        },
      ],
      assetIds: ["old-video"],
      studio: { ...DEFAULT_STUDIO_EXTRAS, canvasElements: [] },
      createdAt: now,
      updatedAt: now,
    });
    const bindings: TemplateBinding[] = [
      {
        variableKey: "video",
        target: {
          kind: "clipAssetId",
          trackId: "tv1",
          clipId: "c1",
        },
      },
    ];
    const { project: next, warnings } = applyTemplateVariables(project, bindings, {
      video: "new-video",
    });
    assert.equal(warnings.length, 0);
    assert.equal(next.tracks[0]!.clips[0]!.assetId, "new-video");
    assert.ok(next.assetIds.includes("new-video"));
  });

  it("variablesForBindings keeps only used keys", () => {
    const vars = variablesForBindings([
      {
        variableKey: "texto",
        target: { kind: "canvasTextContent", elementId: "el1" },
      },
      {
        variableKey: "video",
        target: { kind: "clipAssetId", trackId: "t", clipId: "c" },
      },
    ]);
    assert.deepEqual(
      vars.map((v) => v.key).sort(),
      ["texto", "video"],
    );
  });
});
