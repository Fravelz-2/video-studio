import { isWorkerOnline, musicDir } from "@video-studio/db";
import { spawn } from "node:child_process";
import { mkdir, readdir } from "node:fs/promises";
import { NextResponse } from "next/server";
import { accessOk } from "@/lib/fs-serve";

export const runtime = "nodejs";

function getPythonBin(): string {
  return process.env.PYTHON_PATH ?? process.env.WHISPER_PYTHON ?? "python3";
}

function probeFasterWhisper(): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(
      getPythonBin(),
      ["-c", "import faster_whisper; print('ok')"],
      { env: process.env },
    );
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      resolve(ok);
    };
    const t = setTimeout(() => {
      child.kill("SIGKILL");
      finish(false);
    }, 4000);
    child.on("error", () => {
      clearTimeout(t);
      finish(false);
    });
    child.on("close", (code) => {
      clearTimeout(t);
      finish(code === 0);
    });
  });
}

const FFMPEG_CANDIDATES = ["/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg"] as const;

/** Probe once per process — avoid fs.access on every /api/env-status hit. */
async function resolveFfmpegConfigured(): Promise<boolean> {
  if (process.env.FFMPEG_PATH) return true;
  for (const candidate of FFMPEG_CANDIDATES) {
    if (await accessOk(candidate)) return true;
  }
  return false;
}

const ffmpegConfiguredPromise = resolveFfmpegConfigured();

/** Readiness hints for Automate home. */
export async function GET() {
  let bedMusicReady = false;
  let bedMusicFile: string | null = null;
  try {
    const dir = musicDir();
    await mkdir(dir, { recursive: true });
    const files = await readdir(dir);
    const hit = files.find((f) => /\.(mp3|wav|m4a|aac)$/i.test(f));
    bedMusicReady = Boolean(hit);
    bedMusicFile = hit ?? null;
  } catch {
    bedMusicReady = false;
  }

  const ffmpegHint = await ffmpegConfiguredPromise;

  const whisperMode = (process.env.WHISPER_MODE ?? "local").toLowerCase();
  let whisperReady = whisperMode === "off";
  if (whisperMode !== "off" && !process.env.VERCEL) {
    whisperReady = await probeFasterWhisper();
  }

  const workerOnline = process.env.VERCEL ? false : await isWorkerOnline();

  return NextResponse.json({
    hosted: Boolean(process.env.VERCEL),
    workerOnline,
    bedMusicReady,
    bedMusicFile,
    whisperMode,
    whisperReady,
    whisperModel: process.env.WHISPER_MODEL ?? "small",
    ffmpegConfigured: ffmpegHint,
    tip: "Run `pnpm doctor:env` and `pnpm worker` for the full Automate path.",
  });
}
