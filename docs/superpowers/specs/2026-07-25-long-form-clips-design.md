# Long-form → many clips (feature C)

**Date:** 2026-07-25  
**Status:** Approved  
**Approach:** Real highlight scoring + review gate + N clip export packs on existing job engine

## Goal

Upload a long podcast/stream/VOD → detect strong segments → user review → export **N** Short packs (vertical) with captions, thumbs, and per-clip copy.

## Context

- Presets: `podcast-clips`, `long-highlights`
- Current `highlight-detect` uses fixed 45s windows by word density; single terminal `export`
- Journeys J2–J3; backlog §C

## Design

### Highlight scoring

Score candidate windows with:

1. Word density (transcript)
2. Speech continuity (fewer silence gaps)
3. Keyword/emphasis boost (questions, short punchy phrases)

Emit `{ start, end, score, reason }[]` + project markers. Precision over recall (`maxHighlights`).

### Review gate

When preset/options include `awaitReview: true` (default for `podcast-clips` / `long-highlights`):

1. After `highlight-detect`, job status → `awaiting_review`
2. UI lists candidates; user keep/discard and tweak in/out
3. POST resume with selected ranges → continue clip-batch without re-detect

### Clip batch

New step `clip-batch` (or runner continuation):

For each selected highlight: trim → fit-vertical → slice captions → thumbnail → copywriting → export into `exports/{jobId}/clips/{i}/`.

Artifacts listed in `resultJson`; optional zip at `clips.zip`.

### Acceptance

- [ ] One long upload yields multiple downloadable clip packs after review
- [ ] Weak segments discarded without re-running whole pipeline
- [ ] Survivors open cleanly in editor (project markers / child timelines as needed)

## Out of scope

Collaborative review; realtime ingest.
