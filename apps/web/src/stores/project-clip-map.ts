import type { Clip, Project } from "@video-studio/core";

export function mapClip(
  project: Project,
  clipId: string,
  map: (clip: Clip) => Clip,
): Project {
  return {
    ...project,
    tracks: project.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => (c.id === clipId ? map(c) : c)),
    })),
    updatedAt: new Date().toISOString(),
  };
}
