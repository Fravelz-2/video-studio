# Long-form → clips Implementation Plan

> Spec: [2026-07-25-long-form-clips-design.md](../specs/2026-07-25-long-form-clips-design.md)

**Goal:** Real highlights, review gate, N clip packs.

## Tasks

### Task 1: Scoring
- Replace fixed-window scorer in `highlightDetect` with density + silence continuity + keyword boost

### Task 2: Review gate + resume
- Job status `awaiting_review` after highlight-detect when `awaitReview`
- `POST /api/jobs/[id]/resume` with selected highlights
- Runner pauses / continues with `clip-batch`

### Task 3: clip-batch step
- Trim each range → vertical → captions slice → thumb → copy → export under `clips/{n}/`
- Zip endpoint or artifact `clips.zip`

### Task 4: Review UI
- AutomateClient list keep/discard + batch download when `awaiting_review` / completed multi-clip
