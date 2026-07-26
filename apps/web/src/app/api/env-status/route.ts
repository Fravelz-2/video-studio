import { musicDir } from "@video-studio/db";
import { access, mkdir, readdir } from "node:fs/promises";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Lightweight readiness hints for Automate home (no Python spawn). */
export async function GET() {
  let bedMusicReady = false;
  try {
    const dir = musicDir();
    await mkdir(dir, { recursive: true });
    const files = await readdir(dir);
    bedMusicReady = files.some((f) => /\.(mp3|wav|m4a|aac)$/i.test(f));
  } catch {
    bedMusicReady = false;
  }

  let ffmpegHint = Boolean(process.env.FFMPEG_PATH);
  if (!ffmpegHint) {
    try {
      await access("/usr/bin/ffmpeg");
      ffmpegHint = true;
    } catch {
      try {
        await access("/usr/local/bin/ffmpeg");
        ffmpegHint = true;
      } catch {
        ffmpegHint = false;
      }
    }
  }

  return NextResponse.json({
    bedMusicReady,
    whisperMode: (process.env.WHISPER_MODE ?? "local").toLowerCase(),
    ffmpegConfigured: ffmpegHint,
    tip: "Run `pnpm doctor:env` and `pnpm worker` for the full Automate path.",
  });
}
