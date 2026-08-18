# Desired automation features (backlog)

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Features we **want to add or harden** so Video Studio is automation-first with AI — not only a manual editor. Captured from product direction (2026-07-25); status refreshed 2026-07-26.

**North star:** upload / prompt → automate the boring work → tweak only what matters → export.

**Recommended sequence:** **D** (polish **A**, then **C**, then **B**).

| ID | Feature | Difficulty | Est. effort* | Status |
| --- | --- | --- | --- | --- |
| **A** | Talking-head → Short (one-click pack) | Easy | days–2 weeks | **Polished (2026-07-26)** — Automate home, single caption burn, fit→zoom order, ASR readiness UI, language selector, smart thumb, job rehydrate, doctor/smoke(+ASR) |
| **B** | Prompt → video (AI-authored content) | Very hard | months | **Technical MVP (hidden)** — preset `prompt-to-video` + steps `script`/`tts`/`visuals`/`assemble` exist; UI filters it out; TTS/visuals are synthetic (espeak/sine + FFmpeg slides), not product-quality |
| **C** | Long-form → many clips | Medium | 2–6 weeks | **Hardened v1** — density/continuity/keyword scoring, review gate with in/out tweak, `clip-batch` packs + ZIP + flat `clip-N.*` downloads |
| **D** | Hybrid sequencing (A → C → B) | Easy (planning) | = A + C (+ B later) | Decision — preferred order (unchanged) |

\*Part-time on the current monorepo.

---

## A — Talking Head → Short (productize the default path)

### Want

A reliable one-click path: raw face-cam / monologue → vertical Short with captions, optional music, thumbnail, and download pack — **under ~5 intentional clicks** and useful wall-clock time.

### Already in repo

- Presets: `talking-head-short` (default), `talking-head-short-mvp` (`packages/core/src/presets.ts`)
- Worker steps: `probe`, `silence-cut`, `transcribe`, `fit-vertical`, `burn-captions`, `thumbnail`, `bed-music`, `noise-reduce`, `auto-zoom`, `copywriting`, `export`
- **Automate entry** at `/` (Studio `homeMode` / módulo IA: dropzone + presets); full editor at `/edit/[id]`
- UI Automate panel + job progress + pack downloads + retry

### Gaps closed (2026-07-26)

1. Automate UX as primary home
2. `pnpm doctor:env` + Whisper install path + music dir check
3. Face-aware vertical crop with center fallback
4. Bed music toggle + `storage/music/`
5. Auto-zoom + Abrir en editor + pack CTAs
6. Single caption burn (`export.burn: false` after `burn-captions`)
7. `fit-vertical` before `auto-zoom` with shared `_faceX`
8. ASR readiness in `/api/env-status` + Automate home warning
9. Transcribe language selector (`es`/`en`/`auto`)
10. Smart thumbnail + copy preview + job rehydrate on refresh

### Remaining polish (non-blocking)

- Opt-in LLM copywriting (heuristics + UI preview are in place)
- Deeper face tracking / multi-face (Haar single-frame remains)

### Acceptance (feature done)

- [x] Happy path for a clear Spanish/English talking-head completes without manual FFmpeg
- [x] Pack downloads are publish-usable with light or no timeline edits
- [x] Failed step shows name + retry without re-upload

### Out of scope for A

Prompt-to-video generation; multi-clip batch from one long file (see C).

---

## B — Prompt → video (AI creates the piece)

### Want

User enters a short brief/prompt; the system produces a draft video (script → voice → visuals/B-roll or scenes → captions → export). Timeline is for review, not for building from scratch.

### Already in repo

- Preset `prompt-to-video` and worker steps `script`, `tts`, `visuals`, `assemble`
- `POST /api/projects/from-prompt` (placeholder silent asset)
- **Not** listed in Automate UI (`AutomatePanel` filters the preset)

### Gaps to close (product work)

1. **Script step** — real LLM or structured planner (today: sentence split)
2. **TTS / voiceover** — quality local/cloud voice (today: espeak or sine)
3. **Visuals** — stock/library or generative scenes (today: colored slides + drawtext)
4. **Assembler** — richer timeline from scene plan
5. **Cost & privacy UX** — cloud keys optional; clear when bytes leave the machine
6. **UI mode** — surface preset only when quality bar is met

### Acceptance (feature done)

- [ ] From a one-paragraph prompt, user gets a draft MP4 + editable project that is publish-usable with light edits
- [ ] Works as a **separate mode/preset**, without breaking the upload→Automate path (A)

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
- `scoreHighlightWindows` — density + continuity + keyword/question boost; snap to spoken bounds
- Step `highlight-detect` → job `awaiting_review` → UI keep/discard + in/out tweak → `clip-batch`
- Artifacts: `clips/{n}/` packs, flat `clip-N.mp4|srt|jpg|json`, optional `clips.zip`

### Remaining polish

- Optional LLM ranking; energy from audio peaks (beyond transcript gaps)
- Open individual survivor clips as child projects (markers already written)

### Acceptance (feature done)

- [x] One long upload yields multiple downloadable clip packs after review
- [x] Weak segments can be discarded without re-running the whole pipeline
- [x] Survivors open cleanly in the editor (project markers + Abrir en editor)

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

- [x] Roadmap/phases explicitly prioritize A → C → B.
- [x] New UI/work does not invert that priority without an explicit ADR update.

---

## Mapping to existing docs

| Feature | Related docs |
| --- | --- |
| A | [default-five](../automation/default-five.md), [presets](../automation/presets.md), journey J1 |
| B | [ai/capabilities](../ai/capabilities.md), [providers](../ai/providers.md), [prompt→video design](../superpowers/specs/2026-07-25-prompt-to-video-design.md) |
| C | Presets `podcast-clips` / `long-highlights`, journeys J2–J3, [long-form design](../superpowers/specs/2026-07-25-long-form-clips-design.md) |
| D | [ADR 0003](../adr/0003-automation-first.md), [phases](phases.md) |

## Non-goals (still)

- Collaborative real-time editing, billing/SSO, mobile apps (see [product-vision](../vision/product-vision.md)).
- Replacing Resolve for color-critical cinema.

## Next step

Follow [product-focus.md](product-focus.md): harden A (TTFPS + step errors), validate C with `pnpm smoke:long-clips` + real uploads, editor last-mile only, keep B + mockups frozen.

Further B productization only after A/C quality bar stays green. Specs:

- [Talking Head design](../superpowers/specs/2026-07-25-talking-head-short-design.md) · [plan](../superpowers/plans/2026-07-25-talking-head-short.md)
- [Long-form clips design](../superpowers/specs/2026-07-25-long-form-clips-design.md) · [plan](../superpowers/plans/2026-07-25-long-form-clips.md)
- [Prompt → video design](../superpowers/specs/2026-07-25-prompt-to-video-design.md) · [plan](../superpowers/plans/2026-07-25-prompt-to-video.md)
