import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

export interface CaptionCue {
  start: number;
  end: number;
  text: string;
}

function formatSrtTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function cuesToSrt(cues: CaptionCue[]): string {
  return cues
    .map(
      (c, i) =>
        `${i + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.text}\n`,
    )
    .join("\n");
}

export async function writeSrtFile(
  filePath: string,
  cues: CaptionCue[],
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, cuesToSrt(cues), "utf8");
}

/** Group words into ~caption cues. */
export function wordsToCues(
  words: Array<{ start: number; end: number; text: string }>,
  maxWords = 5,
): CaptionCue[] {
  const cues: CaptionCue[] = [];
  let buf: typeof words = [];
  for (const w of words) {
    buf.push(w);
    if (buf.length >= maxWords) {
      cues.push({
        start: buf[0].start,
        end: buf[buf.length - 1].end,
        text: buf.map((x) => x.text).join(" "),
      });
      buf = [];
    }
  }
  if (buf.length) {
    cues.push({
      start: buf[0].start,
      end: buf[buf.length - 1].end,
      text: buf.map((x) => x.text).join(" "),
    });
  }
  return cues;
}
