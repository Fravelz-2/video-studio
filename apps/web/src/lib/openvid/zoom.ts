import type { ZoomFragment } from "@video-studio/core";
import {
  easeInOutQuart as coreEaseInOutQuart,
  easeOutQuart as coreEaseOutQuart,
  resolveCompositionZoomAt,
  type CompositionZoomState,
  type StudioExtras,
} from "@video-studio/core";

export function easeOutQuart(t: number): number {
  return coreEaseOutQuart(t);
}

export function easeInOutQuart(t: number): number {
  return coreEaseInOutQuart(t);
}

export function resolveZoomVisualAt(
  studio: StudioExtras,
  time: number,
  forExport = false,
): CompositionZoomState | null {
  const fromTracks = resolveCompositionZoomAt(studio, time);
  if (fromTracks) return fromTracks;
  const frag = activeZoomAt(studio.zoomFragments, time);
  if (!frag) return null;
  const z = calculateZoomPhaseState(frag, time, forExport);
  return {
    scale: z.scale,
    focusX: z.focusX,
    focusY: z.focusY,
    rotateX: z.rotateX,
    rotateY: z.rotateY,
    perspective: z.perspective || 800,
  };
}

export function zoomLevelToFactor(level: number): number {
  const minZoom = 1.2;
  const maxZoom = 4.0;
  const normalized = (level - 1) / 9;
  return minZoom + (maxZoom - minZoom) * normalized;
}

export function speedToTransitionMs(speed: number): number {
  const minMs = 150;
  const maxMs = 2000;
  const normalized = (speed - 1) / 9;
  return Math.round(maxMs - (maxMs - minMs) * normalized);
}

export interface ZoomPhaseState {
  phase: "entry" | "hold" | "exit";
  scale: number;
  focusX: number;
  focusY: number;
  progress: number;
  rotateX: number;
  rotateY: number;
  perspective: number;
}

export function calculateZoomPhaseState(
  fragment: ZoomFragment,
  currentTime: number,
  forExport = false,
): ZoomPhaseState {
  const totalDuration = Math.max(0.001, fragment.endTime - fragment.startTime);
  const elapsed = currentTime - fragment.startTime;
  const normalizedTime = Math.max(0, Math.min(1, elapsed / totalDuration));
  const targetScale = zoomLevelToFactor(fragment.zoomLevel);
  const enable3D = fragment.enable3D ?? false;
  const transitionSeconds = speedToTransitionMs(fragment.speed) / 1000;
  const entryEndTime = fragment.startTime + transitionSeconds;
  const exitStartTime = fragment.endTime;
  const holdDuration = Math.max(0, exitStartTime - entryEndTime);

  let rotateX = 0;
  let rotateY = 0;
  let perspective = 0;
  let scale = forExport ? 1 : targetScale;
  let focusX = fragment.focusX;
  let focusY = fragment.focusY;
  let phase: "entry" | "hold" | "exit" = "hold";
  let progress = normalizedTime;

  const movementEndX = fragment.movementEndX ?? fragment.focusX;
  const movementEndY = fragment.movementEndY ?? fragment.focusY;

  if (currentTime < entryEndTime && transitionSeconds > 0) {
    phase = "entry";
    const entryProgress = (currentTime - fragment.startTime) / transitionSeconds;
    progress = Math.max(0, Math.min(1, entryProgress));
    const eased = easeOutQuart(progress);
    if (forExport) scale = 1 + (targetScale - 1) * eased;
  } else if (currentTime >= exitStartTime && transitionSeconds > 0) {
    phase = "exit";
    const exitProgress = (currentTime - exitStartTime) / transitionSeconds;
    progress = Math.max(0, Math.min(1, exitProgress));
    const eased = easeOutQuart(progress);
    if (forExport) scale = targetScale - (targetScale - 1) * eased;
    if (fragment.movementEnabled) {
      focusX = movementEndX;
      focusY = movementEndY;
    }
  } else {
    phase = "hold";
    if (forExport) scale = targetScale;
    if (fragment.movementEnabled && holdDuration > 0) {
      const movementStartTime = entryEndTime;
      const movementEndTime = exitStartTime;
      const movementDuration = movementEndTime - movementStartTime;
      if (
        currentTime >= movementStartTime &&
        currentTime <= movementEndTime &&
        movementDuration > 0
      ) {
        const mp = (currentTime - movementStartTime) / movementDuration;
        const eased = easeInOutQuart(Math.min(1, mp));
        focusX = fragment.focusX + (movementEndX - fragment.focusX) * eased;
        focusY = fragment.focusY + (movementEndY - fragment.focusY) * eased;
        progress = mp;
      } else if (currentTime > movementEndTime) {
        focusX = movementEndX;
        focusY = movementEndY;
      }
    }
  }

  if (enable3D) {
    const intensity = (fragment.perspective3DIntensity ?? 50) / 100;
    const baseAngleX = fragment.perspective3DAngleX ?? 0;
    const baseAngleY = fragment.perspective3DAngleY ?? 0;
    let effect3DOpacity = 0;
    if (phase === "entry") {
      effect3DOpacity = Math.min(
        1,
        ((currentTime - fragment.startTime) / transitionSeconds) * 1.2,
      );
    } else if (phase === "exit") {
      effect3DOpacity = Math.max(
        0,
        1 - (currentTime - exitStartTime) / transitionSeconds,
      );
    } else {
      effect3DOpacity = 1;
    }
    const smoothOpacity = easeInOutQuart(effect3DOpacity);
    perspective = 500;
    const maxRotation = 32 * intensity;
    rotateX = (baseAngleX / 45) * maxRotation * smoothOpacity;
    rotateY = (baseAngleY / 45) * maxRotation * smoothOpacity;
  }

  return { phase, scale, focusX, focusY, progress, rotateX, rotateY, perspective };
}

export function createZoomFragment(startTime: number, endTime: number): ZoomFragment {
  return {
    id: `zoom_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    startTime,
    endTime,
    zoomLevel: 5,
    speed: 5,
    focusX: 50,
    focusY: 50,
    movementEnabled: false,
  };
}

export function activeZoomAt(
  fragments: ZoomFragment[],
  time: number,
): ZoomFragment | null {
  return (
    fragments.find((f) => time >= f.startTime && time <= f.endTime + speedToTransitionMs(f.speed) / 1000) ??
    null
  );
}
