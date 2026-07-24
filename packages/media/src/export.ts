import { mkdir } from "node:fs/promises";
import path from "node:path";
import { getFfmpegPath, runCommand } from "./ffmpeg";

export type ExportProfile =
  | "youtube-1080"
  | "shorts-1080"
  | "square-1080"
  | "proxy-540";

const PROFILES: Record<
  ExportProfile,
  { w: number; h: number; vf?: string }
> = {
  "youtube-1080": { w: 1920, h: 1080 },
  "shorts-1080": { w: 1080, h: 1920 },
  "square-1080": { w: 1080, h: 1080 },
  "proxy-540": { w: 960, h: 540 },
};

export async function exportMedia(opts: {
  input: string;
  output: string;
  profile?: string;
  subtitleFile?: string;
  extraAf?: string[];
  extraVf?: string[];
}): Promise<void> {
  await mkdir(path.dirname(opts.output), { recursive: true });
  const profile = (opts.profile ?? "youtube-1080") as ExportProfile;
  const p = PROFILES[profile] ?? PROFILES["youtube-1080"];

  const vf: string[] = [
    `scale=${p.w}:${p.h}:force_original_aspect_ratio=increase`,
    `crop=${p.w}:${p.h}`,
    ...(opts.extraVf ?? []),
  ];
  if (opts.subtitleFile) {
    const escaped = opts.subtitleFile.replace(/\\/g, "/").replace(/:/g, "\\:");
    vf.push(`subtitles='${escaped}'`);
  }

  const args = [
    "-y",
    "-i",
    opts.input,
    "-vf",
    vf.join(","),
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
    opts.output,
  ];

  if (opts.extraAf?.length) {
    const i = args.indexOf("-c:v");
    args.splice(i, 0, "-af", opts.extraAf.join(","));
  }

  await runCommand(getFfmpegPath(), args);
}

export async function fitVerticalCenter(
  input: string,
  output: string,
): Promise<void> {
  await exportMedia({
    input,
    output,
    profile: "shorts-1080",
  });
}

export async function extractThumbnail(
  input: string,
  output: string,
  atSec?: number,
): Promise<void> {
  await mkdir(path.dirname(output), { recursive: true });
  const ss = atSec ?? 1;
  await runCommand(getFfmpegPath(), [
    "-y",
    "-ss",
    String(ss),
    "-i",
    input,
    "-frames:v",
    "1",
    "-q:v",
    "2",
    output,
  ]);
}

export async function noiseReduce(
  input: string,
  output: string,
): Promise<void> {
  await mkdir(path.dirname(output), { recursive: true });
  await runCommand(getFfmpegPath(), [
    "-y",
    "-i",
    input,
    "-af",
    "afftdn=nf=-25",
    "-c:v",
    "copy",
    output,
  ]);
}

export async function mixBedMusic(opts: {
  input: string;
  music: string;
  output: string;
  musicVolume?: number;
}): Promise<void> {
  await mkdir(path.dirname(opts.output), { recursive: true });
  const vol = opts.musicVolume ?? 0.12;
  await runCommand(getFfmpegPath(), [
    "-y",
    "-i",
    opts.input,
    "-stream_loop",
    "-1",
    "-i",
    opts.music,
    "-filter_complex",
    `[1:a]volume=${vol}[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=2[a]`,
    "-map",
    "0:v",
    "-map",
    "[a]",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-shortest",
    opts.output,
  ]);
}

export function buildCopyArgs(input: string, output: string): string[] {
  return ["-y", "-i", input, "-c", "copy", output];
}
