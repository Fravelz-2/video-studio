import { createId, wordsToCues, type Project, type Clip } from "@video-studio/core";

export type CaptionCue = { start: number; end: number; text: string };

function parseTimecode(tc: string): number {
  const m = tc.trim().match(/^(\d{2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return 0;
  const ms = m[4].padEnd(3, "0").slice(0, 3);
  return (
    Number(m[1]) * 3600 +
    Number(m[2]) * 60 +
    Number(m[3]) +
    Number(ms) / 1000
  );
}

/** Minimal SRT parser for Automate → editor last-mile. */
export function parseSrt(raw: string): CaptionCue[] {
  const blocks = raw.replace(/\r\n/g, "\n").trim().split(/\n\s*\n/);
  const cues: CaptionCue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.length);
    if (lines.length < 2) continue;
    const timingIdx = lines[0].includes("-->") ? 0 : 1;
    const timing = lines[timingIdx];
    if (!timing?.includes("-->")) continue;
    const [startRaw, endRaw] = timing.split("-->").map((s) => s.trim());
    const text = lines.slice(timingIdx + 1).join("\n").trim();
    if (!text) continue;
    const start = parseTimecode(startRaw);
    const end = parseTimecode(endRaw);
    if (!(end > start)) continue;
    cues.push({ start, end, text });
  }
  return cues;
}

function ensureCaptionTrack(project: Project): Project {
  const existing = project.tracks.find((t) => t.type === "caption");
  if (existing) return project;
  return {
    ...project,
    tracks: [
      ...project.tracks,
      {
        id: createId(),
        type: "caption" as const,
        name: "Captions",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function cuesToCaptionClips(project: Project, cues: CaptionCue[]): Clip[] {
  const assetId = project.assetIds[0] ?? createId();
  return cues.map((c) => ({
    id: createId(),
    assetId,
    start: c.start,
    duration: Math.max(0.2, c.end - c.start),
    in: 0,
    out: Math.max(0.2, c.end - c.start),
    transform: {
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
    },
    effects: [],
    label: c.text,
  }));
}

export function applyCaptionCuesToProject(
  project: Project,
  cues: CaptionCue[],
): Project {
  if (!cues.length) return project;
  const next = ensureCaptionTrack(project);
  const track = next.tracks.find((t) => t.type === "caption")!;
  const clips = cuesToCaptionClips(next, cues);
  return {
    ...next,
    tracks: next.tracks.map((t) =>
      t.id === track.id ? { ...t, clips } : t,
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function applyTranscriptWordsToProject(
  project: Project,
  words: Array<{ start: number; end: number; text: string }>,
): Project {
  return applyCaptionCuesToProject(project, wordsToCues(words));
}
