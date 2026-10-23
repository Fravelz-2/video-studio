# Keyframes & animation system

**Date:** 2026-07-25  
**Status:** Approved  
**Approach:** Property tracks per target (CapCut-like)

## Goal

Generic keyframe animation for clips, canvas elements, and studio look, with one interpolator in `@video-studio/core`, Inspector diamonds + timeline lanes + graph editor, and preview ↔ Studio export parity.

## Data model

```ts
type EasingId =
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "easeOutQuart"
  | "easeInOutQuart";

interface Keyframe {
  id: string;
  t: number; // local seconds on the target
  value: number;
  easingOut: EasingId;
}

type AnimProperty =
  | "x" | "y" | "scaleX" | "scaleY" | "rotation" | "opacity"
  | "cropX" | "cropY" | "cropW" | "cropH" | "gain"
  | "width" | "height"
  | "brightness" | "contrast" | "saturation" | "masterVolume";

interface KeyframeTrack {
  property: AnimProperty;
  keyframes: Keyframe[]; // sorted by t
}
```

- `Clip.animation?: KeyframeTrack[]` — base values remain `transform` + `effects` (opacity/gain).
- `CanvasElement.animation?: KeyframeTrack[]` plus `start` / `duration` (default full composition).
- `StudioExtras.animation?: KeyframeTrack[]` — look color + masterVolume.
- If a property track has ≥1 keyframe, interpolation wins over the static base for that property.

## Evaluation

- `interpolateNumber(keyframes, localT)` — hold outside range; ease between pairs.
- `resolveClipVisualAt(clip, timelineT)` → `{ transform, opacity, gain }`.
- `resolveCanvasElementAt(el, timelineT, compositionDuration)` → resolved layout/opacity.
- `resolveLookAt(studio, timelineT)` → color grade + masterVolume.
- Preview (`VideoCanvas`) and Studio export (`drawStudioFrame`) both call the same resolvers.

## Editing

- Mutators: upsert/move/delete keyframe, setEasing, ensureTrack, applyPreset, remap on trim/split.
- Auto-keyframe: when a property already has keyframes (or animate mode), changing the value at playhead upserts a KF.
- Undo: diamond/graph drags use `beginGesture` / `endGesture`.

## Zoom unification

- `ZoomPanel` writes composition/clip keyframe tracks (scale + focus as x/y).
- Runtime prefers `studio.animation` / clip tracks; on load, migrate `zoomFragments` and legacy `Effect.zoom` into tracks.
- Worker `autoZoom` writes generic tracks.

## UI

1. Inspector — diamond toggle per property; displayed value = resolved at playhead.
2. Timeline — expandable property lanes under selected clip with draggable diamonds (snap).
3. Graph editor — value×time for active property; easing presets only (no free Bézier v1).
4. Presets — fade in/out, zoom punch.

## Out of scope v1

- Worker FFmpeg arbitrary curves
- Free Bézier / velocity graphs
- Native multi-clip crossfade
- Speed-ramp time remap

## Files

- `packages/core/src/keyframes.ts`, `mutators/keyframes.ts`, `resolve-playback.ts`, `types.ts`, `studio-extras.ts`
- `apps/web` Inspector, Timeline, GraphEditor, VideoCanvas, draw-frame, project-store, ZoomPanel
- Docs: architecture + editor specs
