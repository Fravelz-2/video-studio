# Multi-select clips — Design

**Date:** 2026-07-25  
**Status:** Approved — Approach 1 + full batch ops (option 3)

## Model
- `selectedClipIds: string[]` source of truth.
- Sync `selectedClipId` = last id (primary).
- Linked A/V partners auto-included.

## Selection
- Tool **Select (V)**: click replace; Ctrl/Cmd toggle. No Shift-range.
- Tool **Multi (A)**:
  - Click → toggle clip.
  - Ctrl/Cmd+click → select from clicked item’s start to end of timeline (all tracks).
  - Shift+click → range on the **same lane only** (same track for clips; same element row for canvas elements).
- Empty clear; canvas element select clears clips (and vice versa via clip patch).
- Toolbar: multi tool; mouse-pointer select icon.

## Ops
- Group drag same Δt; batch split/delete; inspector applies to all.

## Out of scope
- Marquee; mixed canvas+clip selection set.
