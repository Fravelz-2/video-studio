import type { AssetProbe } from "@video-studio/core";
import { emptyProbe } from "@video-studio/core";
import { getFfprobePath, runCommand } from "./ffmpeg";

interface FfprobeJson {
  format?: { duration?: string };
  streams?: Array<{
    codec_type?: string;
    codec_name?: string;
    width?: number;
    height?: number;
    avg_frame_rate?: string;
  }>;
}

function parseFps(rate: string | undefined): number | null {
  if (!rate || rate === "0/0") return null;
  const [a, b] = rate.split("/").map(Number);
  if (!b) return Number.isFinite(a) ? a : null;
  return a / b;
}

/** Probe a media file with ffprobe JSON. Stub-ready for P2 silence-cut. */
export async function probeFile(filePath: string): Promise<AssetProbe> {
  const { stdout } = await runCommand(getFfprobePath(), [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);
  const data = JSON.parse(stdout) as FfprobeJson;
  const probe = emptyProbe();
  const duration = data.format?.duration;
  probe.durationSec = duration ? Number(duration) : null;
  const video = data.streams?.find((s) => s.codec_type === "video");
  const audio = data.streams?.find((s) => s.codec_type === "audio");
  if (video) {
    probe.width = video.width ?? null;
    probe.height = video.height ?? null;
    probe.fps = parseFps(video.avg_frame_rate);
    probe.videoCodec = video.codec_name ?? null;
  }
  if (audio) probe.audioCodec = audio.codec_name ?? null;
  return probe;
}

/** Build FFmpeg args for silence removal (implemented fully in P2). */
export function buildSilenceCutArgs(input: string, output: string): string[] {
  return [
    "-y",
    "-i",
    input,
    "-af",
    "silenceremove=start_periods=1:start_silence=0.4:start_threshold=-35dB:detection=peak",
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
    output,
  ];
}
