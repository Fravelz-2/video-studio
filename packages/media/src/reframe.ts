import { mkdir } from "node:fs/promises";
import path from "node:path";
import { getFfmpegPath, runCommand } from "./ffmpeg";
import { exportMedia } from "./export";
import { probeFile } from "./probe";

export {
  detectFaceCenterXFromImage,
  estimateFaceCenterX,
  getPythonBin,
  type FaceEstimate,
} from "./face-detect";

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
  const hasAudio = Boolean(probe.audioCodec);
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
    ...(hasAudio
      ? (["-c:a", "aac", "-b:a", "192k"] as const)
      : (["-an"] as const)),
    "-movflags",
    "+faststart",
    output,
  ]);
}

/**
 * Prefer face-aware crop when `detected` (or legacy numeric offset ≠ center).
 * On failure use center crop.
 */
export async function fitVerticalSmart(
  input: string,
  output: string,
  faceCenterX?: number | { faceX: number; detected: boolean },
): Promise<"face" | "center"> {
  let x: number | undefined;
  let useFace = false;
  if (typeof faceCenterX === "number" && Number.isFinite(faceCenterX)) {
    x = faceCenterX;
    useFace = Math.abs(faceCenterX - 0.5) > 0.02;
  } else if (
    faceCenterX &&
    typeof faceCenterX === "object" &&
    Number.isFinite(faceCenterX.faceX)
  ) {
    x = faceCenterX.faceX;
    useFace = faceCenterX.detected || Math.abs(faceCenterX.faceX - 0.5) > 0.02;
  }

  if (useFace && x != null) {
    try {
      await fitVerticalFace(input, output, x);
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
  const probe = await probeFile(input);
  const hasAudio = Boolean(probe.audioCodec);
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
    ...(hasAudio ? (["-c:a", "aac"] as const) : (["-an"] as const)),
    output,
  ]);
}
