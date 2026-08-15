import { isCloudParityEnv, isSoftDbEnv, musicDir } from "@video-studio/db";
import { spawn } from "node:child_process";
import { access, mkdir, readdir } from "node:fs/promises";
import { NextResponse } from "next/server";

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

/** Readiness hints for Automate home + soft-DB / cloud parity flags. */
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

  const whisperMode = (process.env.WHISPER_MODE ?? "local").toLowerCase();
  let whisperReady = whisperMode === "off";
  if (whisperMode !== "off") {
    whisperReady = await probeFasterWhisper();
  }

  const mediaBackend =
    (process.env.MEDIA_BACKEND ?? "local").trim().toLowerCase() === "r2"
      ? "r2"
      : "local";
  const cloudParity = isCloudParityEnv();
  const softDb = isSoftDbEnv();

  return NextResponse.json({
    bedMusicReady,
    bedMusicFile,
    whisperMode,
    whisperReady,
    whisperModel: process.env.WHISPER_MODEL ?? "small",
    ffmpegConfigured: ffmpegHint,
    mediaBackend,
    cloudParity,
    softDb,
    tip: cloudParity
      ? softDb
        ? "Conectado a producción (soft-DB on) — menos autosave/polls. SOFT_DB=0 para apagar."
        : "Conectado a producción — no ejecutes `pnpm worker` si Railway está activo."
      : "Run `pnpm doctor:env` and `pnpm worker` for the full Automate path.",
  });
}
