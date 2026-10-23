import { createId } from "../id";
import type { Clip, Project, Track } from "../types";
import { DEFAULT_TRANSFORM } from "../types";

export interface KeepRange {
  start: number;
  end: number;
}

/** Apply keep-ranges from silence detection onto a single video+audio pair of tracks. */
export function applySilenceCuts(
  project: Project,
  assetId: string,
  keep: KeepRange[],
): Project {
  const clips: Clip[] = [];
  let cursor = 0;
  for (const range of keep) {
    const duration = Math.max(0, range.end - range.start);
    if (duration < 0.05) continue;
    clips.push({
      id: createId(),
      assetId,
      start: cursor,
      duration,
      in: range.start,
      out: range.end,
      transform: { ...DEFAULT_TRANSFORM },
      effects: [],
    });
    cursor += duration;
  }

  const videoTrack: Track = {
    id: createId(),
    type: "video",
    name: "V1",
    muted: false,
    locked: false,
    hidden: false,
    clips: clips.map((c) => ({ ...c, id: createId() })),
  };
  const audioTrack: Track = {
    id: createId(),
    type: "audio",
    name: "A1",
    muted: false,
    locked: false,
    hidden: false,
    clips: clips.map((c) => ({ ...c, id: createId() })),
  };

  return {
    ...project,
    tracks: [videoTrack, audioTrack],
    updatedAt: new Date().toISOString(),
  };
}
