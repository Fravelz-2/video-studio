import { mkdir } from "node:fs/promises";
import path from "node:path";
import { getFfmpegPath, runCommand } from "./ffmpeg";

export function filmstripTileWidth(): number {
  return 80;
}

/** Taller tiles so timeline media lanes (≈76px) stay sharp when stretched. */
export function filmstripTileHeight(): number {
  return 72;
}

/** Scale+pad filter shared by filmstrip tiles and single-frame posters. */
export function timelinePosterScaleFilter(): string {
  const tileW = filmstripTileWidth();
  const tileH = filmstripTileHeight();
  return `scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease,pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2`;
}

/** Target fps for filmstrip sampling (~1 frame / 2s, denser for short clips). */
export function filmstripFps(durationSec: number): number {
  const d = Math.max(0.1, durationSec);
  if (d <= 2) return Math.min(4, 2 / d);
  return 0.5;
}

/**
 * Render a mono waveform PNG for timeline audio clips.
 * Uses FFmpeg showwavespic (requires audio stream).
 */
export async function generateTimelineWaveform(
  input: string,
  output: string,
  width = 800,
  height = 88,
): Promise<void> {
  await mkdir(path.dirname(output), { recursive: true });
  await runCommand(getFfmpegPath(), [
    "-y",
    "-i",
    input,
    "-filter_complex",
    `aformat=channel_layouts=mono,compand,showwavespic=s=${width}x${height}:colors=#c4b5fd`,
    "-frames:v",
    "1",
    output,
  ]);
}

/**
 * Single scaled frame for timeline clips (poster / lightweight filmstrip).
 * Writes the same path shape as filmstrip.jpg so the editor UI stays unchanged.
 */
export async function generateTimelinePoster(
  input: string,
  output: string,
  opts?: { atSec?: number; isImage?: boolean },
): Promise<void> {
  await mkdir(path.dirname(output), { recursive: true });
  const vf = timelinePosterScaleFilter();

  if (opts?.isImage) {
    await runCommand(getFfmpegPath(), [
      "-y",
      "-i",
      input,
      "-vf",
      vf,
      "-frames:v",
      "1",
      "-q:v",
      "4",
      output,
    ]);
    return;
  }

  const atSec = opts?.atSec ?? 1;
  await runCommand(getFfmpegPath(), [
    "-y",
    "-ss",
    String(Math.max(0, atSec)),
    "-i",
    input,
    "-vf",
    vf,
    "-frames:v",
    "1",
    "-q:v",
    "4",
    output,
  ]);
}

/**
 * Render a horizontal filmstrip JPG (tiled frames) for video/image clips.
 */
export async function generateTimelineFilmstrip(
  input: string,
  output: string,
  opts?: { durationSec?: number | null; isImage?: boolean },
): Promise<void> {
  await mkdir(path.dirname(output), { recursive: true });
  const vfBase = timelinePosterScaleFilter();

  if (opts?.isImage) {
    await runCommand(getFfmpegPath(), [
      "-y",
      "-i",
      input,
      "-vf",
      vfBase,
      "-frames:v",
      "1",
      "-q:v",
      "4",
      output,
    ]);
    return;
  }

  const duration = opts?.durationSec ?? 10;
  const fps = filmstripFps(duration);
  const tiles = Math.max(1, Math.min(40, Math.ceil(duration * fps)));

  await runCommand(getFfmpegPath(), [
    "-y",
    "-i",
    input,
    "-vf",
    `fps=${fps},${vfBase},tile=${tiles}x1`,
    "-frames:v",
    "1",
    "-q:v",
    "4",
    output,
  ]);
}
