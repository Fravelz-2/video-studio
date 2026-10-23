import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCopyFromTranscript,
  scoreHighlightWindows,
} from "./copywriting";

describe("buildCopyFromTranscript", () => {
  it("builds title and hashtags from Spanish text", () => {
    const copy = buildCopyFromTranscript(
      "Este es un tip importante sobre edición de video. Nunca ignores el audio.",
      "Proyecto",
    );
    assert.ok(copy.title.length > 0);
    assert.match(copy.title, /^[A-ZÁÉÍÓÚÑ]/i);
    assert.ok(copy.hashtags.some((h) => h.startsWith("#")));
    assert.ok(copy.hashtags.includes("#shorts"));
    assert.ok(copy.description.includes("#"));
  });

  it("prefers a strong sentence for the title", () => {
    const copy = buildCopyFromTranscript(
      "Hola a todos. Cómo editar video más rápido con un tip clave. Fin.",
      "Proyecto",
    );
    assert.match(copy.title.toLowerCase(), /cómo|tip|clave/);
  });
});

describe("scoreHighlightWindows", () => {
  it("returns non-overlapping high-density windows", () => {
    const words = [];
    for (let i = 0; i < 120; i++) {
      words.push({
        start: i * 0.35,
        end: i * 0.35 + 0.28,
        text: i % 10 === 0 ? "importante" : `palabra${i}`,
      });
    }
    const hits = scoreHighlightWindows(words, {
      maxHighlights: 3,
      windowSec: 18,
    });
    assert.ok(hits.length >= 1);
    assert.ok(hits.length <= 3);
    for (let i = 1; i < hits.length; i++) {
      assert.ok(hits[i].start >= hits[i - 1].end);
    }
  });

  it("boosts question-like spans", () => {
    const words = [];
    for (let i = 0; i < 40; i++) {
      words.push({
        start: i * 0.4,
        end: i * 0.4 + 0.3,
        text: i === 5 ? "cómo" : i === 6 ? "editar" : `palabra${i}`,
      });
    }
    // Second denser block without boost words
    for (let i = 0; i < 40; i++) {
      words.push({
        start: 40 + i * 0.4,
        end: 40 + i * 0.4 + 0.3,
        text: `otro${i}`,
      });
    }
    const hits = scoreHighlightWindows(words, {
      maxHighlights: 2,
      windowSec: 14,
    });
    assert.ok(hits.length >= 1);
    assert.ok(hits.some((h) => /cómo|editar/i.test(h.reason)));
  });

  it("returns empty for empty transcript", () => {
    assert.deepEqual(scoreHighlightWindows([]), []);
  });
});
