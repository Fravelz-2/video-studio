# Multi-select clips — Design

**Date:** 2026-07-25  
**Status:** Approved — Approach 1 + full batch ops (option 3)

## Model
- `selectedClipIds: string[]` source of truth.
- Sync `selectedClipId` = last id (primary).
- Linked A/V partners auto-included.

## Selection
- Click replace; Ctrl/Cmd toggle; Shift range same track; empty clear.
- Toolbar: multi tool; mouse-pointer select icon.
- Canvas element select clears clips.

## Ops
- Group drag same Δt; batch split/delete; inspector applies to all.

## Out of scope
- Marquee; mixed canvas+clip selection.
