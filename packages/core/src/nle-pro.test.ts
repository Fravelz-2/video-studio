import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addCatalogEffect,
  EFFECT_CATALOG,
  normalizeEffectStack,
  reorderEffectStack,
  toggleEffectEnabled,
} from "./effect-catalog";
import {
  closeGapsOnTrack,
  insertSpacer,
  moveClipResult,
  rollEdit,
  slipClip,
} from "./mutators/timeline";
import type { Clip, Project, Track } from "./types";
import { DEFAULT_TRANSFORM } from "./types";
import { createId } from "./id";

function makeClip(partial: Partial<Clip> & { id: string }): Clip {
  return {
    assetId: "a1",
    start: 0,
    duration: 2,
    in: 0,
    out: 2,
    transform: { ...DEFAULT_TRANSFORM },
    effects: [],
    ...partial,
  };
}

function makeProject(clips: Clip[]): Project {
  const trackId = "t1";
  const track: Track = {
    id: trackId,
    type: "video",
    name: "V1",
    muted: false,
    locked: false,
    hidden: false,
    clips,
  };
  const now = new Date().toISOString();
  return {
    id: "p1",
    name: "test",
    fps: 30,
    width: 1080,
    height: 1920,
    tracks: [track],
    assetIds: ["a1"],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };
}

describe("effect-catalog stack", () => {
  it("normalizes and toggles enabled", () => {
    const effects = addCatalogEffect([], "speed");
    const stack = normalizeEffectStack(effects);
    assert.equal(stack.length, 1);
    assert.equal(stack[0].enabled, true);
    const toggled = toggleEffectEnabled(stack, stack[0].stackId!);
    assert.equal(toggled[0].enabled, false);
  });

  it("reorders stack", () => {
    let effects = addCatalogEffect([], "speed");
    effects = addCatalogEffect(effects, "opacity");
    const stack = normalizeEffectStack(effects);
    assert.equal(stack.length, 2);
    const reordered = reorderEffectStack(stack, 0, 1);
    assert.equal(reordered[0].type, "opacity");
    assert.equal(reordered[1].type, "speed");
  });

  it("has catalog entries", () => {
    assert.ok(EFFECT_CATALOG.length >= 5);
  });

  it("stacks distinct filters and replaces the same filter id", () => {
    let effects = addCatalogEffect([], "filter-blur");
    effects = addCatalogEffect(effects, "filter-vignette");
    assert.equal(effects.filter((e) => e.type === "filter").length, 2);
    effects = addCatalogEffect(effects, "filter-blur");
    const filters = effects.filter(
      (e): e is Extract<(typeof effects)[number], { type: "filter" }> =>
        e.type === "filter",
    );
    assert.equal(filters.length, 2);
    assert.ok(filters.some((e) => e.id === "vignette"));
    assert.equal(filters.filter((e) => e.id === "blur").length, 1);
  });

  it("exposes param schema on visual catalog entries", () => {
    const blur = EFFECT_CATALOG.find((e) => e.id === "filter-blur");
    assert.ok(blur?.params?.some((p) => p.key === "amount"));
    const vignette = EFFECT_CATALOG.find((e) => e.id === "filter-vignette");
    assert.ok(vignette?.params?.some((p) => p.key === "softness"));
  });
});

describe("timeline slip/roll/spacer", () => {
  it("slips media window", () => {
    const c = makeClip({ id: "c1", in: 1, out: 3, duration: 2, start: 0 });
    const p = slipClip(makeProject([c]), "c1", 0.5);
    const next = p.tracks[0].clips[0];
    assert.ok(Math.abs(next.in - 1.5) < 1e-6);
    assert.ok(Math.abs(next.out - 3.5) < 1e-6);
    assert.equal(next.start, 0);
    assert.equal(next.duration, 2);
  });

  it("rolls shared cut", () => {
    const left = makeClip({
      id: "L",
      start: 0,
      duration: 2,
      in: 0,
      out: 2,
    });
    const right = makeClip({
      id: "R",
      start: 2,
      duration: 2,
      in: 0,
      out: 2,
    });
    const p = rollEdit(makeProject([left, right]), "L", "R", 0.25);
    const clips = p.tracks[0].clips;
    const L = clips.find((c) => c.id === "L")!;
    const R = clips.find((c) => c.id === "R")!;
    assert.ok(Math.abs(L.duration - 2.25) < 1e-6);
    assert.ok(Math.abs(R.start - 2.25) < 1e-6);
  });

  it("inserts spacer and closes gaps", () => {
    const a = makeClip({ id: "a", start: 0, duration: 1, in: 0, out: 1 });
    const b = makeClip({ id: "b", start: 1, duration: 1, in: 0, out: 1 });
    let p = insertSpacer(makeProject([a, b]), "t1", 1, 0.5);
    assert.ok(Math.abs(p.tracks[0].clips.find((c) => c.id === "b")!.start - 1.5) < 1e-6);
    p = closeGapsOnTrack(p, "t1");
    assert.ok(Math.abs(p.tracks[0].clips.find((c) => c.id === "b")!.start - 1) < 1e-6);
  });

  it("reports not_found when destination track is missing", () => {
    const p = makeProject([makeClip({ id: "c1" })]);
    const result = moveClipResult(p, "c1", { trackId: "missing", start: 0 });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "not_found");
  });
});

void createId;
