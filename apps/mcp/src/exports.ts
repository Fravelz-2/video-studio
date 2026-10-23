const ALLOWED = new Set([
  "output.mp4",
  "captions.srt",
  "copy.json",
  "cover.jpg",
  "clips.zip",
  "script.json",
]);

const CLIP_FLAT = /^clip-([1-9]\d{0,2})\.(mp4|srt|jpg|json)$/;

export function isAllowedExportName(name: string): boolean {
  const safe = name.split(/[/\\]/).pop() ?? name;
  if (ALLOWED.has(safe)) return true;
  const m = CLIP_FLAT.exec(safe);
  if (!m) return false;
  const n = Number(m[1]);
  return n >= 1 && n <= 100;
}

export const TALKING_HEAD_ARTIFACTS = [
  "output.mp4",
  "captions.srt",
  "cover.jpg",
  "copy.json",
] as const;
