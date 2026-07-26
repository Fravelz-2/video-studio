# NLE pro-lite (Ola 2)

**Date:** 2026-07-26  
**Status:** Implemented (core + UI)  
**Inspired by:** Kdenlive UX patterns (effect stack, mixes, trim modes, captions, mixer)

## Delivered

1. **Declarative effect catalog** — `packages/core/src/effect-catalog.ts` + stack reorder / bypass / delete in Inspector → Efectos
2. **Same-track mix** — fade / crossfade with duration handle (Inspector)
3. **Trim modes** — slip / slide / roll + spacer + close gaps (Inspector NLE tools + mutators)
4. **Captions panel** — module Subs: import SRT, edit cue text/timing
5. **Audio mixer** — mute + solo per audio track (solo respected in `resolvePlaybackAt`)
6. **Motion presets** — Ken Burns In / ← / → (+ existing fade/zoom/slide)

## Tests

- `packages/core/src/nle-pro.test.ts`
- Existing clip-effects / keyframes suites still green
