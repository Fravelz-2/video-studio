import type { Keyframe } from "@video-studio/core";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { buildZoompanExprs } from "./auto-zoom";
import { buildBedMusicDuckFilter } from "./bed-music";
import { getFfmpegPath, runCommand } from "./ffmpeg";
import { subtitlesFilter } from "./ffmpeg-escape";
import { probeFile } from "./probe";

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
  const probe = await probeFile(opts.input);
  const hasAudio = Boolean(probe.audioCodec);
  const alreadySized =
    probe.width === p.w && probe.height === p.h;

  const vf: string[] = [];
  if (!alreadySized) {
    vf.push(
      `scale=${p.w}:${p.h}:force_original_aspect_ratio=increase`,
      `crop=${p.w}:${p.h}`,
    );
  }
  if (opts.extraVf?.length) vf.push(...opts.extraVf);
  if (opts.subtitleFile) {
    vf.push(subtitlesFilter(opts.subtitleFile));
  }

  const args = [
    "-y",
    "-i",
    opts.input,
    ...(vf.length ? (["-vf", vf.join(",")] as const) : []),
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
    opts.output,
  ];

  if (hasAudio && opts.extraAf?.length) {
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
  const probe = await probeFile(input);
  if (!probe.audioCodec) {
    await runCommand(getFfmpegPath(), [
      "-y",
      "-i",
      input,
      "-c",
      "copy",
      output,
    ]);
    return;
  }
  const args = [
    "-y",
    "-i",
    input,
    "-af",
    "afftdn=nf=-25",
    ...(probe.videoCodec
      ? (["-c:v", "copy"] as const)
      : (["-vn"] as const)),
    "-c:a",
    "aac",
    output,
  ];
  await runCommand(getFfmpegPath(), args);
}

export async function mixBedMusic(opts: {
  input: string;
  music: string;
  output: string;
  musicVolume?: number;
  /** When true (default), duck bed under voice via sidechaincompress. */
  duck?: boolean;
}): Promise<void> {
  await mkdir(path.dirname(opts.output), { recursive: true });
  const probe = await probeFile(opts.input);
  if (!probe.audioCodec) {
    throw new Error(
      "bed-music requires an audio stream on the program input (voice/video)",
    );
  }
  const vol = opts.musicVolume ?? 0.14;
  const duck = opts.duck !== false;
  const filter = duck
    ? buildBedMusicDuckFilter(vol)
    : `[1:a]volume=${vol}[m];[0:a][m]amix=inputs=2:duration=first:dropout_transition=2[a]`;
  const hasVideo = Boolean(probe.videoCodec);
  await runCommand(getFfmpegPath(), [
    "-y",
    "-i",
    opts.input,
    "-stream_loop",
    "-1",
    "-i",
    opts.music,
    "-filter_complex",
    filter,
    ...(hasVideo
      ? (["-map", "0:v", "-map", "[a]", "-c:v", "copy"] as const)
      : (["-map", "[a]", "-vn"] as const)),
    "-c:a",
    "aac",
    "-shortest",
    opts.output,
  ]);
}

/**
 * Export applying scale keyframes via zoompan (minimal KF fidelity for Automate A).
 */
export async function exportWithScaleKeyframes(opts: {
  input: string;
  output: string;
  scaleKeyframes: Keyframe[];
  faceX?: number;
  profile?: string;
  subtitleFile?: string;
}): Promise<void> {
  await mkdir(path.dirname(opts.output), { recursive: true });
  const probe = await probeFile(opts.input);
  const profile = (opts.profile ?? "shorts-1080") as ExportProfile;
  const p = PROFILES[profile] ?? PROFILES["shorts-1080"];
  const fps = Math.max(1, Math.round(probe.fps ?? 30));
  const exprs = buildZoompanExprs(opts.scaleKeyframes, {
    faceX: opts.faceX ?? 0.5,
    fps,
    width: p.w,
    height: p.h,
  });
  const duration = probe.durationSec ?? 1;
  const frames = Math.max(1, Math.ceil(duration * fps));
  const hasAudio = Boolean(probe.audioCodec);
  // d=1 → one output frame per input frame; fps drives timeline via `on`
  const vfParts = [
    `scale=${p.w}:${p.h}:force_original_aspect_ratio=increase`,
    `crop=${p.w}:${p.h}`,
    `zoompan=z='${exprs.z}':x='${exprs.x}':y='${exprs.y}':d=1:s=${exprs.s}:fps=${fps}`,
  ];
  if (opts.subtitleFile) {
    vfParts.push(subtitlesFilter(opts.subtitleFile));
  }
  await runCommand(getFfmpegPath(), [
    "-y",
    "-i",
    opts.input,
    "-vf",
    vfParts.join(","),
    "-frames:v",
    String(frames),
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
    opts.output,
  ]);
}

export function buildCopyArgs(input: string, output: string): string[] {
  return ["-y", "-i", input, "-c", "copy", output];
}
