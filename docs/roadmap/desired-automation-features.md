# Desired automation features (backlog)

Features we **want to add or harden** so Video Studio is automation-first with AI — not only a manual editor. Captured from product direction (2026-07-25).

**North star:** upload / prompt → automate the boring work → tweak only what matters → export.

**Recommended sequence:** **D** (polish **A**, then **C**, then **B**).

| ID | Feature | Difficulty | Est. effort* | Status |
| --- | --- | --- | --- | --- |
| **A** | Talking-head → Short (one-click pack) | Easy | days–2 weeks | **Hardened (2026-07-26)** — face crop, ducking, auto-zoom+export KF, Abrir en editor, doctor/smoke |
| **B** | Prompt → video (AI-authored content) | Very hard | months | Not started — new product surface |
| **C** | Long-form → many clips | Medium | 2–6 weeks | Skeleton — weak detect, no multi-clip pack |
| **D** | Hybrid sequencing (A → C → B) | Easy (planning) | = A + C (+ B later) | Decision — preferred order |

\*Part-time on the current monorepo.

---

## A — Talking Head → Short (productize the default path)

### Want

A reliable one-click path: raw face-cam / monologue → vertical Short with captions, optional music, thumbnail, and download pack — **under ~5 intentional clicks** and useful wall-clock time.

### Already in repo

- Presets: `talking-head-short-mvp`, `talking-head-short` (`packages/core/src/presets.ts`)
- Worker steps: `probe`, `silence-cut`, `transcribe`, `fit-vertical`, `burn-captions`, `thumbnail`, `bed-music`, `noise-reduce`, `auto-zoom`, `copywriting`, `export`
- UI Automate surface + job progress

### Gaps to close (feature work)

1. **Automate UX as primary home** — dropzone + preset + Process feels like the product; editor is secondary.
2. **Reliable ASR** — Whisper/faster-whisper install path documented and default-on; no placeholder cues in happy path.
3. **Better vertical crop** — face-aware when possible; center crop only as fallback.
4. **Music bed that works** — tracks in `storage/music/`, ducking, clear skip/enable in UI.
5. **Honest auto-zoom** — speech/face-driven punches, not only generic keyframes.
6. **Useful copywriting** — titles/hashtags from transcript (local or opt-in LLM), not naive string slices.
7. **Download pack polish** — MP4 + SRT + JPG (+ copy JSON) with clear CTAs and **Open in editor**.

### Acceptance (feature done)

- [ ] Happy path for a clear Spanish/English talking-head completes without manual FFmpeg.
- [ ] Pack downloads are publish-usable with light or no timeline edits.
- [ ] Failed step shows name + retry without re-upload.

### Out of scope for A

Prompt-to-video generation; multi-clip batch from one long file (see C).

---

## B — Prompt → video (AI creates the piece)

### Want

User enters a short brief/prompt; the system produces a draft video (script → voice → visuals/B-roll or scenes → captions → export). Timeline is for review, not for building from scratch.

### Already in repo

- Almost nothing generative: no TTS, no script LLM step, no scene/B-roll generation, no “from prompt” preset.
- Pipeline/job infrastructure can host new steps later.

### Gaps to close (feature work)

1. **Script step** — prompt → structured script (scenes, VO lines, duration targets).
2. **TTS / voiceover** — local or opt-in cloud; timed audio asset.
3. **Visuals** — stock/library search, stills + Ken Burns, and/or generative images/video (opt-in APIs).
4. **Assembler** — build `Project` timeline from scene plan; then reuse export/captions.
5. **Cost & privacy UX** — cloud keys optional; clear when bytes leave the machine.
6. **Quality loop** — regenerate scene / VO without restarting the whole job.

### Acceptance (feature done)

- [ ] From a one-paragraph prompt, user gets a draft MP4 + editable project.
- [ ] Works as a **separate mode/preset**, without breaking the upload→Automate path (A).

### Out of scope for B (v1 of this feature)

Cinema-grade generative video; multi-user SaaS quotas.

### Why later

Different product risk (cost, quality, APIs). Build on stable A/C pipelines first.

---

## C — Long-form → many clips

### Want

Upload a long podcast, stream, or VOD → detect strong segments → review list → export **N** Shorts/clips (vertical/square) with captions, thumbs, and per-clip copy.

### Already in repo

- Presets: `podcast-clips`, `long-highlights`
- Step `highlight-detect` (crude: fixed windows scored by word density)
- Markers on project; single `export` at end of preset (not a true multi-clip pack)

### Gaps to close (feature work)

1. **Real highlight scoring** — transcript + energy/silence + optional LLM ranking; precision over recall.
2. **Split into clip jobs** — for each selected highlight: trim → vertical → captions → thumb → copy → export.
3. **Review UI** — list clips with score/reason; keep/discard; adjust in/out before batch export.
4. **Batch artifacts** — folder/zip of N packs, not one long export.
5. **Confirmation gate** — optional pause after detect (journey J3).

### Acceptance (feature done)

- [ ] One long upload yields multiple downloadable clip packs after review.
- [ ] Weak segments can be discarded without re-running the whole pipeline.
- [ ] Surviving clips open cleanly in the editor.

### Out of scope for C

Full collaborative review; realtime streaming ingest.

---

## D — Hybrid sequencing (how we ship the above)

### Want

One product roadmap that keeps automation first:

1. **Ship A** as the default delightful path (productize existing MVP).
2. **Then C** on the same job/preset engine (multi-clip value).
3. **Then B** as an additional Automate mode (“From prompt”), reusing assemble → export.

### Rules

- Do not block A on B.
- Editor polish is allowed when it serves Automate output (open in editor, captions, crops) — not as a substitute for the Automate happy path.
- Same `Project` + pipeline steps for all modes ([ADR 0003](../adr/0003-automation-first.md)).

### Acceptance (feature done)

- [ ] Roadmap/phases explicitly prioritize A → C → B.
- [ ] New UI/work does not invert that priority without an explicit ADR update.

---

## Mapping to existing docs

| Feature | Related docs |
| --- | --- |
| A | [default-five](../automation/default-five.md), [presets](../automation/presets.md), journey J1 |
| B | [ai/capabilities](../ai/capabilities.md), [providers](../ai/providers.md) — extend when designing B |
| C | Presets `podcast-clips` / `long-highlights`, journeys J2–J3 |
| D | [ADR 0003](../adr/0003-automation-first.md), [phases](phases.md) |

## Non-goals (still)

- Collaborative real-time editing, billing/SSO, mobile apps (see [product-vision](../vision/product-vision.md)).
- Replacing Resolve for color-critical cinema.

## Next step

Specs and plans for A → C → B:

- [Talking Head design](../superpowers/specs/2026-07-25-talking-head-short-design.md) · [plan](../superpowers/plans/2026-07-25-talking-head-short.md)
- [Long-form clips design](../superpowers/specs/2026-07-25-long-form-clips-design.md) · [plan](../superpowers/plans/2026-07-25-long-form-clips.md)
- [Prompt → video design](../superpowers/specs/2026-07-25-prompt-to-video-design.md) · [plan](../superpowers/plans/2026-07-25-prompt-to-video.md)

When implementing further polish, follow those plans task-by-task.
