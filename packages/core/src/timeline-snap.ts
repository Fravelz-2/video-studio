import type { AssetKind, Clip, Project, Track, TrackType } from "./types";

export type PlacementMode = "snap-edge" | "strict";

export type SnapTarget = {
  time: number;
  kind: "playhead" | "marker" | "clip-edge" | "origin";
};

export function frameSnap(t: number, fps: number): number {
  const f = Math.max(1, fps || 30);
  return Math.round(Math.max(0, t) * f) / f;
}

/** Convert 8px snap threshold at current zoom to seconds. */
export function pxThresholdToSec(zoomPxPerSec: number, px = 8): number {
  if (zoomPxPerSec <= 0) return 0.1;
  return px / zoomPxPerSec;
}

export function collectSnapTargets(
  project: Project,
  opts: {
    playhead?: number;
    excludeClipId?: string | null;
    excludeClipIds?: string[] | null;
    trackId?: string | null;
  } = {},
): SnapTarget[] {
  const excluded = new Set<string>();
  if (opts.excludeClipId) excluded.add(opts.excludeClipId);
  if (opts.excludeClipIds) {
    for (const id of opts.excludeClipIds) excluded.add(id);
  }
  const targets: SnapTarget[] = [{ time: 0, kind: "origin" }];
  if (opts.playhead != null && Number.isFinite(opts.playhead)) {
    targets.push({ time: Math.max(0, opts.playhead), kind: "playhead" });
  }
  for (const m of project.markers) {
    if (m.label === "__color") continue;
    targets.push({ time: Math.max(0, m.time), kind: "marker" });
  }
  for (const track of project.tracks) {
    if (opts.trackId && track.id !== opts.trackId) continue;
    for (const clip of track.clips) {
      if (excluded.has(clip.id)) continue;
      targets.push({ time: clip.start, kind: "clip-edge" });
      targets.push({ time: clip.start + clip.duration, kind: "clip-edge" });
    }
  }
  return targets;
}

export function snapTime(
  t: number,
  targets: SnapTarget[],
  thresholdSec: number,
): { time: number; snapped: boolean; target: SnapTarget | null } {
  if (thresholdSec <= 0 || targets.length === 0) {
    return { time: t, snapped: false, target: null };
  }
  let best: SnapTarget | null = null;
  let bestDist = Infinity;
  for (const target of targets) {
    const d = Math.abs(target.time - t);
    if (d <= thresholdSec && d < bestDist) {
      bestDist = d;
      best = target;
    }
  }
  if (!best) return { time: t, snapped: false, target: null };
  return { time: best.time, snapped: true, target: best };
}

function intervalsOverlap(
  aStart: number,
  aDur: number,
  bStart: number,
  bDur: number,
): boolean {
  return aStart < bStart + bDur - 1e-6 && aStart + aDur > bStart + 1e-6;
}

export function wouldOverlap(
  clips: Clip[],
  excludeId: string,
  duration: number,
  start: number,
): boolean {
  for (const c of clips) {
    if (c.id === excludeId) continue;
    if (intervalsOverlap(start, duration, c.start, c.duration)) return true;
  }
  return false;
}

/**
 * Find a valid non-overlapping start.
 * - snap-edge: if desired overlaps, try nearest edge placements within threshold;
 *   if none within threshold, still pick closest valid edge (CapCut-like stick).
 * - strict: return null if desired overlaps (no teleport).
 */
export function findNonOverlappingPlacement(
  clips: Clip[],
  excludeId: string,
  duration: number,
  desiredStart: number,
  mode: PlacementMode,
  edgeSnapThresholdSec = 0.25,
): number | null {
  const start0 = Math.max(0, desiredStart);
  if (!wouldOverlap(clips, excludeId, duration, start0)) {
    return start0;
  }

  if (mode === "strict") return null;

  const others = clips
    .filter((c) => c.id !== excludeId)
    .sort((a, b) => a.start - b.start);

  const candidates: number[] = [0];
  for (const o of others) {
    candidates.push(o.start + o.duration);
    candidates.push(Math.max(0, o.start - duration));
  }

  let best: number | null = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const s = Math.max(0, c);
    if (wouldOverlap(clips, excludeId, duration, s)) continue;
    const dist = Math.abs(s - start0);
    if (dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }

  if (best == null) return null;
  // Magnet: only stick when the nearest free edge is within threshold.
  if (bestDist > edgeSnapThresholdSec) return null;
  return best;
}

/** Map asset kind → preferred timeline track type. */
export function trackTypeForAssetKind(kind: AssetKind): TrackType {
  if (kind === "audio") return "audio";
  if (kind === "image") return "overlay";
  return "video";
}

export function assetFitsTrack(kind: AssetKind, trackType: TrackType): boolean {
  const want = trackTypeForAssetKind(kind);
  if (want === trackType) return true;
  // Allow video assets on overlay tracks as B-roll.
  if (kind === "video" && trackType === "overlay") return true;
  return false;
}

export function clipFitsTrack(
  sourceType: TrackType,
  destType: TrackType,
): boolean {
  return sourceType === destType;
}

export function getClipOnProject(
  project: Project,
  clipId: string,
): { track: Track; clip: Clip } | null {
  for (const track of project.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}
