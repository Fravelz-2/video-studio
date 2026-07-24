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
          id: createId(),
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

export function rippleDelete(
  project: Project,
  trackId: string,
  clipId: string,
): Project {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (track.id !== trackId) return track;
      const target = track.clips.find((c) => c.id === clipId);
      if (!target) return track;
      const remaining = track.clips
        .filter((c) => c.id !== clipId)
        .sort((a, b) => a.start - b.start);
      let cursor = 0;
      const compacted: Clip[] = remaining.map((c) => {
        const next = { ...c, start: cursor };
        cursor += c.duration;
        return next;
      });
      // shift other tracks after delete point
      void target;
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
