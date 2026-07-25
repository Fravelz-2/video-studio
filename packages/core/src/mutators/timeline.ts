import { createId } from "../id";
import type { Clip, Project, Track } from "../types";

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
        const left: Clip = {
          ...clip,
          duration: local,
          out: clip.in + local,
        };
        const right: Clip = {
          ...clip,
          id: createId(),
          start: clip.start + local,
          duration: clip.duration - local,
          in: clip.in + local,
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
          return {
            ...clip,
            in: inn,
            out,
            duration: Math.max(0, out - inn),
            start: next.start ?? clip.start,
          };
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

export function moveClip(
  project: Project,
  clipId: string,
  target: { trackId: string; start: number },
): Project {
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
  if (!moving || !sourceTrack) return project;

  const dest = project.tracks.find((t) => t.id === target.trackId);
  if (!dest || dest.locked) return project;
  if (dest.type !== sourceTrack.type) return project;

  const without = project.tracks.map((track) => ({
    ...track,
    clips:
      track.id === sourceTrack!.id
        ? track.clips.filter((c) => c.id !== clipId)
        : track.clips,
  }));

  const destAfter = without.find((t) => t.id === dest.id)!;
  const start = resolveNonOverlappingStart(
    destAfter.clips,
    clipId,
    moving.duration,
    target.start,
  );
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
  | { ok: false; reason: "not_found" | "locked" | "type_mismatch"; project: Project };

export function moveClipResult(
  project: Project,
  clipId: string,
  target: { trackId: string; start: number },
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

  return { ok: true, project: moveClip(project, clipId, target) };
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
