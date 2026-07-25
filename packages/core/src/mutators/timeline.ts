import { createId } from "../id";
import type { Clip, Project, Track } from "../types";
import {
  findNonOverlappingPlacement,
  getClipOnProject,
  wouldOverlap,
  type PlacementMode,
} from "../timeline-snap";
import {
  animationForSplit,
  remapClipAnimationAfterTrim,
} from "./keyframes";

export function splitClip(
  project: Project,
  trackId: string,
  clipId: string,
  atTimelineTime: number,
): Project {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (track.id !== trackId) return track;
      const clips: Clip[] = [];
      for (const clip of track.clips) {
        if (clip.id !== clipId) {
          clips.push(clip);
          continue;
        }
        const local = atTimelineTime - clip.start;
        if (local <= 0.01 || local >= clip.duration - 0.01) {
          clips.push(clip);
          continue;
        }
        const { left: leftAnim, right: rightAnim } = animationForSplit(
          clip,
          local,
        );
        const left: Clip = {
          ...clip,
          duration: local,
          out: clip.in + local,
          animation: leftAnim,
        };
        const right: Clip = {
          ...clip,
          id: createId(),
          start: clip.start + local,
          duration: clip.duration - local,
          in: clip.in + local,
          animation: rightAnim,
        };
        clips.push(left, right);
      }
      return { ...track, clips };
    }),
    updatedAt: new Date().toISOString(),
  };
}

export function trimClip(
  project: Project,
  trackId: string,
  clipId: string,
  next: { in?: number; out?: number; start?: number },
): Project {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (track.id !== trackId) return track;
      return {
        ...track,
        clips: track.clips.map((clip) => {
          if (clip.id !== clipId) return clip;
          const inn = next.in ?? clip.in;
          const out = next.out ?? clip.out;
          return remapClipAnimationAfterTrim({
            ...clip,
            in: inn,
            out,
            duration: Math.max(0, out - inn),
            start: next.start ?? clip.start,
          });
        }),
      };
    }),
    updatedAt: new Date().toISOString(),
  };
}

/** Push `desiredStart` forward until the interval does not overlap other clips. */
export function resolveNonOverlappingStart(
  clips: Clip[],
  excludeId: string,
  duration: number,
  desiredStart: number,
): number {
  let start = Math.max(0, desiredStart);
  const others = clips
    .filter((c) => c.id !== excludeId)
    .sort((a, b) => a.start - b.start);
  for (const o of others) {
    const end = start + duration;
    if (end <= o.start + 1e-6) break;
    if (start < o.start + o.duration && end > o.start) {
      start = o.start + o.duration;
    }
  }
  return start;
}

export type MoveClipOptions = {
  mode?: PlacementMode;
  edgeSnapThresholdSec?: number;
};

/**
 * Move a clip to a track/time. Returns null when placement is invalid
 * under the chosen mode (overlap in strict, type/locked, etc.).
 */
export function moveClip(
  project: Project,
  clipId: string,
  target: { trackId: string; start: number },
  options: MoveClipOptions = {},
): Project | null {
  let moving: Clip | null = null;
  let sourceTrack: Track | null = null;
  for (const track of project.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) {
      moving = clip;
      sourceTrack = track;
      break;
    }
  }
  if (!moving || !sourceTrack) return null;

  const dest = project.tracks.find((t) => t.id === target.trackId);
  if (!dest || dest.locked) return null;
  if (dest.type !== sourceTrack.type) return null;

  const without = project.tracks.map((track) => ({
    ...track,
    clips:
      track.id === sourceTrack!.id
        ? track.clips.filter((c) => c.id !== clipId)
        : track.clips,
  }));

  const destAfter = without.find((t) => t.id === dest.id)!;
  const mode = options.mode ?? "snap-edge";
  const start = findNonOverlappingPlacement(
    destAfter.clips,
    clipId,
    moving.duration,
    target.start,
    mode,
    options.edgeSnapThresholdSec,
  );
  if (start == null) return null;

  const placed: Clip = { ...moving, start };

  return {
    ...project,
    tracks: without.map((track) =>
      track.id === dest.id
        ? { ...track, clips: [...track.clips, placed] }
        : track,
    ),
    updatedAt: new Date().toISOString(),
  };
}

/** Pack clips on one track to t=0 with no gaps (not multi-track ripple). */
export function rippleDelete(
  project: Project,
  trackId: string,
  clipId: string,
): Project {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (track.id !== trackId) return track;
      const remaining = track.clips
        .filter((c) => c.id !== clipId)
        .sort((a, b) => a.start - b.start);
      let cursor = 0;
      const compacted: Clip[] = remaining.map((c) => {
        const next = { ...c, start: cursor };
        cursor += c.duration;
        return next;
      });
      return { ...track, clips: compacted };
    }),
    updatedAt: new Date().toISOString(),
  };
}

export type MoveClipResult =
  | { ok: true; project: Project }
  | {
      ok: false;
      reason: "not_found" | "locked" | "type_mismatch" | "overlap";
      project: Project;
    };

export function moveClipResult(
  project: Project,
  clipId: string,
  target: { trackId: string; start: number },
  options: MoveClipOptions = {},
): MoveClipResult {
  let moving: Clip | null = null;
  let sourceTrack: Track | null = null;
  for (const track of project.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) {
      moving = clip;
      sourceTrack = track;
      break;
    }
  }
  if (!moving || !sourceTrack) {
    return { ok: false, reason: "not_found", project };
  }

  const dest = project.tracks.find((t) => t.id === target.trackId);
  if (!dest || dest.locked) {
    return { ok: false, reason: "locked", project };
  }
  if (dest.type !== sourceTrack.type) {
    return { ok: false, reason: "type_mismatch", project };
  }

  const next = moveClip(project, clipId, target, options);
  if (!next) {
    return { ok: false, reason: "overlap", project };
  }
  return { ok: true, project: next };
}

/**
 * Move a group of clips by the same time delta as the leader.
 * Leader may change tracks; others stay on their tracks.
 */
export function moveClipGroup(
  project: Project,
  leaderId: string,
  selectedIds: string[],
  target: { trackId: string; start: number },
): MoveClipResult {
  const ids = [
    ...new Set(
      selectedIds.includes(leaderId) ? selectedIds : [leaderId],
    ),
  ];
  if (ids.length <= 1) {
    return moveClipResult(project, leaderId, target, { mode: "strict" });
  }

  const leaderFound = getClipOnProject(project, leaderId);
  if (!leaderFound) return { ok: false, reason: "not_found", project };

  const moving: Array<{ track: Track; clip: Clip }> = [];
  let minStart = Infinity;
  for (const id of ids) {
    const found = getClipOnProject(project, id);
    if (!found) return { ok: false, reason: "not_found", project };
    if (found.track.locked) return { ok: false, reason: "locked", project };
    moving.push(found);
    minStart = Math.min(minStart, found.clip.start);
  }

  const rawDelta = target.start - leaderFound.clip.start;
  const delta = Math.max(rawDelta, -minStart);
  const idSet = new Set(ids);

  let next: Project = {
    ...project,
    tracks: project.tracks.map((t) => ({
      ...t,
      clips: t.clips.filter((c) => !idSet.has(c.id)),
    })),
    updatedAt: new Date().toISOString(),
  };

  const placements = moving.map(({ track, clip }) => ({
    trackId: clip.id === leaderId ? target.trackId : track.id,
    sourceType: track.type,
    clip: { ...clip, start: Math.max(0, clip.start + delta) },
  }));

  for (const p of placements) {
    const dest = next.tracks.find((t) => t.id === p.trackId);
    if (!dest || dest.locked) {
      return { ok: false, reason: "locked", project };
    }
    if (dest.type !== p.sourceType) {
      return { ok: false, reason: "type_mismatch", project };
    }
    if (
      wouldOverlap(dest.clips, p.clip.id, p.clip.duration, p.clip.start)
    ) {
      return { ok: false, reason: "overlap", project };
    }
  }

  for (const p of placements) {
    next = {
      ...next,
      tracks: next.tracks.map((t) =>
        t.id === p.trackId
          ? { ...t, clips: [...t.clips, p.clip] }
          : t,
      ),
      updatedAt: new Date().toISOString(),
    };
  }

  return { ok: true, project: next };
}

/** Ripple-delete many clips (compact each affected track). */
export function rippleDeleteMany(
  project: Project,
  clipIds: string[],
): Project {
  const idSet = new Set(clipIds);
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      const remaining = track.clips
        .filter((c) => !idSet.has(c.id))
        .sort((a, b) => a.start - b.start);
      let cursor = 0;
      const compacted: Clip[] = remaining.map((c) => {
        const next = { ...c, start: cursor };
        cursor += c.duration;
        return next;
      });
      return { ...track, clips: compacted };
    }),
    updatedAt: new Date().toISOString(),
  };
}

export function addMarker(
  project: Project,
  marker: Omit<Project["markers"][number], "id"> & { id?: string },
): Project {
  return {
    ...project,
    markers: [
      ...project.markers,
      {
        id: marker.id ?? createId(),
        time: marker.time,
        label: marker.label,
        color: marker.color,
        kind: marker.kind,
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function ensureTracks(project: Project): Project {
  if (project.tracks.length > 0) return project;
  const empty = (type: Track["type"], name: string): Track => ({
    id: createId(),
    type,
    name,
    muted: false,
    locked: false,
    hidden: false,
    clips: [],
  });
  return {
    ...project,
    tracks: [empty("video", "V1"), empty("audio", "A1")],
  };
}

const TRACK_TYPE_PREFIX: Record<Track["type"], string> = {
  video: "V",
  overlay: "V",
  audio: "A",
  caption: "C",
};

const TRACK_TYPE_LABEL: Record<Track["type"], string> = {
  video: "video",
  overlay: "overlay",
  audio: "audio",
  caption: "caption",
};

/** Append an empty track of the given type with an auto name (V3, A2, …). */
export function addTrack(
  project: Project,
  type: Track["type"],
  opts?: { name?: string; insertIndex?: number },
): Project {
  const sameType = project.tracks.filter((t) => t.type === type).length;
  const prefix = TRACK_TYPE_PREFIX[type];
  const name =
    opts?.name ??
    `${prefix}${sameType + 1} · ${TRACK_TYPE_LABEL[type]}`;
  const track: Track = {
    id: createId(),
    type,
    name,
    muted: false,
    locked: false,
    hidden: false,
    clips: [],
  };
  const tracks = [...project.tracks];
  const idx =
    opts?.insertIndex != null
      ? Math.max(0, Math.min(tracks.length, opts.insertIndex))
      : tracks.length;
  tracks.splice(idx, 0, track);
  return {
    ...project,
    tracks,
    updatedAt: new Date().toISOString(),
  };
}
