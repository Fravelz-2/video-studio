import { writeFile, mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import { getFfmpegPath, getFfprobePath, runCommand } from "./ffmpeg";

export interface SilenceOptions {
  thresholdDb?: number;
  minSilenceMs?: number;
  padMs?: number;
}

export interface KeepRange {
  start: number;
  end: number;
}

async function getDuration(input: string): Promise<number> {
  const { stdout } = await runCommand(getFfprobePath(), [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    input,
  ]);
  return Number(stdout.trim()) || 0;
}

/** Detect silence via ffmpeg silencedetect; return keep ranges. */
export async function detectKeepRanges(
  input: string,
  opts: SilenceOptions = {},
): Promise<KeepRange[]> {
  const thresholdDb = opts.thresholdDb ?? -35;
  const minSilenceMs = opts.minSilenceMs ?? 400;
  const padMs = opts.padMs ?? 120;
  const minSilenceSec = minSilenceMs / 1000;
  const padSec = padMs / 1000;

  const { stderr } = await runCommand(getFfmpegPath(), [
    "-hide_banner",
    "-i",
    input,
    "-af",
    `silencedetect=noise=${thresholdDb}dB:d=${minSilenceSec}`,
    "-f",
    "null",
    "-",
  ]);

  const duration = await getDuration(input);
  const starts: number[] = [];
  const ends: number[] = [];
  for (const m of stderr.matchAll(/silence_start:\s*([0-9.]+)/g)) {
    starts.push(Number(m[1]));
  }
  for (const m of stderr.matchAll(/silence_end:\s*([0-9.]+)/g)) {
    ends.push(Number(m[1]));
  }

  const silences: KeepRange[] = [];
  for (let i = 0; i < starts.length; i++) {
    silences.push({ start: starts[i], end: ends[i] ?? duration });
  }

  const keep: KeepRange[] = [];
  let cursor = 0;
  for (const s of silences) {
    const keepEnd = Math.max(cursor, s.start - padSec);
    if (keepEnd > cursor + 0.05) {
      keep.push({ start: cursor, end: keepEnd });
    }
    cursor = Math.min(duration, s.end + padSec);
  }
  if (cursor < duration - 0.05) {
    keep.push({ start: cursor, end: duration });
  }
  if (keep.length === 0) {
    return [{ start: 0, end: duration }];
  }
  return keep;
}

async function cleanupSilenceTemps(
  parts: string[],
  listFile: string | null,
): Promise<void> {
  for (const part of parts) {
    try {
      await unlink(part);
    } catch {
      /* ignore */
    }
  }
  if (listFile) {
    try {
      await unlink(listFile);
    } catch {
      /* ignore */
    }
  }
}

/** Cut and concat keep ranges into a single output file. */
export async function renderSilenceCut(
  input: string,
  output: string,
  keep: KeepRange[],
): Promise<void> {
  await mkdir(path.dirname(output), { recursive: true });
  const parts: string[] = [];
  let listFile: string | null = null;
  try {
    for (let i = 0; i < keep.length; i++) {
      const part = `${output}.part${i}.mp4`;
      await runCommand(getFfmpegPath(), [
        "-y",
        "-ss",
        String(keep[i].start),
        "-to",
        String(keep[i].end),
        "-i",
        input,
        "-c",
        "copy",
        part,
      ]);
      parts.push(part);
    }
    if (parts.length === 1) {
      await runCommand(getFfmpegPath(), [
        "-y",
        "-i",
        parts[0],
        "-c",
        "copy",
        output,
      ]);
      return;
    }
    listFile = `${output}.txt`;
    const list = parts
      .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
      .join("\n");
    await writeFile(listFile, list, "utf8");
    await runCommand(getFfmpegPath(), [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
      "-c",
      "copy",
      output,
    ]);
  } finally {
    await cleanupSilenceTemps(parts, listFile);
  }
}
