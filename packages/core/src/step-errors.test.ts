import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  describePipelineStepFailure,
  formatPipelineStepError,
  pipelineStepLabel,
} from "./step-errors";

describe("formatPipelineStepError", () => {
  it("prefixes step key and adds ASR hint", () => {
    const msg = formatPipelineStepError("transcribe", "whisper exit 1");
    assert.match(msg, /^Paso «transcribe» falló: whisper exit 1\./);
    assert.match(msg, /doctor:env/);
  });

  it("is idempotent when already prefixed", () => {
    const once = formatPipelineStepError("export", "disk full");
    const twice = formatPipelineStepError("export", once);
    assert.equal(twice, once);
  });

  it("falls back to pipeline key", () => {
    const msg = formatPipelineStepError(null, "boom");
    assert.equal(msg, "Paso «pipeline» falló: boom.");
  });
});

describe("describePipelineStepFailure", () => {
  it("avoids duplicating Paso prefix from worker", () => {
    const worker = formatPipelineStepError("bed-music", "no tracks");
    const ui = describePipelineStepFailure("bed-music", worker, worker);
    assert.match(ui, /^Falló «bed-music» \(Música de fondo\):/);
    assert.doesNotMatch(ui, /Falló «bed-music».+Paso «bed-music»/);
    assert.match(ui, /no tracks/);
  });

  it("uses step log over job error when present", () => {
    const ui = describePipelineStepFailure(
      "probe",
      "generic",
      "Paso «probe» falló: bad container.",
    );
    assert.match(ui, /bad container/);
    assert.doesNotMatch(ui, /generic/);
  });
});

describe("pipelineStepLabel", () => {
  it("returns known labels", () => {
    assert.equal(pipelineStepLabel("transcribe"), "Transcripción (ASR)");
  });
});
