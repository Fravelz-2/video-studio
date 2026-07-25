import { mkdir } from "node:fs/promises";
import path from "node:path";
import { getFfmpegPath, runCommand } from "./ffmpeg";
import { exportMedia } from "./export";
import { probeFile } from "./probe";

/**
 * Crop to 9:16 around a normalized face center X (0–1). Falls back to center.
 */
export async function fitVerticalFace(
  input: string,
  output: string,
  faceCenterX = 0.5,
): Promise<void> {
  const probe = await probeFile(input);
  const w = probe.width ?? 1920;
  const h = probe.height ?? 1080;
  const targetAspect = 9 / 16;
  let cropW: number;
  let cropH: number;
  if (w / h > targetAspect) {
    cropH = h;
    cropW = Math.round(h * targetAspect);
  } else {
    cropW = w;
    cropH = Math.round(w / targetAspect);
  }
  const cx = Math.min(1, Math.max(0, faceCenterX)) * w;
  let x = Math.round(cx - cropW / 2);
  x = Math.max(0, Math.min(w - cropW, x));
  const y = Math.max(0, Math.round((h - cropH) / 2));

  await mkdir(path.dirname(output), { recursive: true });
  await runCommand(getFfmpegPath(), [
    "-y",
    "-i",
    input,
    "-vf",
    `crop=${cropW}:${cropH}:${x}:${y},scale=1080:1920`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    output,
  ]);
}

/** Prefer face-aware crop; on failure use center crop. */
export async function fitVerticalSmart(
  input: string,
  output: string,
  faceCenterX?: number,
): Promise<"face" | "center"> {
  if (faceCenterX != null && Number.isFinite(faceCenterX)) {
    try {
      await fitVerticalFace(input, output, faceCenterX);
      return "face";
    } catch {
      /* fall through */
    }
  }
  await exportMedia({ input, output, profile: "shorts-1080" });
  return "center";
}

export async function trimSegment(
  input: string,
  output: string,
  startSec: number,
  endSec: number,
): Promise<void> {
  await mkdir(path.dirname(output), { recursive: true });
  const dur = Math.max(0.1, endSec - startSec);
  await runCommand(getFfmpegPath(), [
    "-y",
    "-ss",
    String(Math.max(0, startSec)),
    "-i",
    input,
    "-t",
    String(dur),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-c:a",
    "aac",
    output,
  ]);
}

/** Crude face X heuristic (talking-head center). Optional mid-frame sample for future CV. */
export async function estimateFaceCenterX(input: string): Promise<number> {
  try {
    const probe = await probeFile(input);
    const at = Math.max(0.5, (probe.durationSec ?? 2) * 0.35);
    const tmp = path.join(path.dirname(input), `face-sample-${Date.now()}.jpg`);
    await runCommand(getFfmpegPath(), [
      "-y",
      "-ss",
      String(at),
      "-i",
      input,
      "-frames:v",
      "1",
      "-q:v",
      "5",
      tmp,
    ]);
    // Placeholder until a local face model lands; center is safe default.
    void tmp;
    return 0.5;
  } catch {
    return 0.5;
  }
}
