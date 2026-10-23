import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import {
  wordsToCues,
  type CaptionCue,
} from "@video-studio/core";

export type { CaptionCue };
export { wordsToCues };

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
