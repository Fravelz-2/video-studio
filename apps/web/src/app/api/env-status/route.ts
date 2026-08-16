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
    }, 1500);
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

function mediaBackendFlag(): "local" | "r2" {
  return (process.env.MEDIA_BACKEND ?? "local").trim().toLowerCase() === "r2"
    ? "r2"
    : "local";
}

const FFMPEG_CANDIDATE_PATHS = ["/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg"] as const;

/** Probe once per process — avoid fs.access on every /api/env-status hit. */
async function resolveFfmpegConfigured(): Promise<boolean> {
  if (process.env.FFMPEG_PATH) return true;
  for (const candidate of FFMPEG_CANDIDATE_PATHS) {
    try {
      await access(candidate);
      return true;
    } catch {
      /* try next */
    }
  }
  return false;
}

const ffmpegConfiguredPromise = resolveFfmpegConfigured();

function tipFor(cloudParity: boolean, softDb: boolean): string {
  if (cloudParity) {
    return softDb
      ? "Conectado a producción (soft-DB on) — menos autosave/polls. SOFT_DB=0 para apagar."
      : "Conectado a producción — no ejecutes `pnpm worker` si Railway está activo.";
  }
  return "Run `pnpm doctor:env` and `pnpm worker` for the full Automate path.";
}

/**
 * Readiness hints for Automate home + soft-DB / cloud parity flags.
 * `?lite=1` returns only env flags (no fs/python probes) for fast AuthGate/softDb.
 */
export async function GET(req: Request) {
  const lite = new URL(req.url).searchParams.get("lite") === "1";
  const mediaBackend = mediaBackendFlag();
  const cloudParity = isCloudParityEnv();
  const softDb = isSoftDbEnv();

  if (lite) {
    return NextResponse.json({
      mediaBackend,
      cloudParity,
      softDb,
      tip: tipFor(cloudParity, softDb),
    });
  }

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
  // Serverless / Vercel: never spawn Python — can hang up to the probe timeout.
  if (whisperMode !== "off" && !process.env.VERCEL) {
    whisperReady = await probeFasterWhisper();
  }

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
    tip: tipFor(cloudParity, softDb),
  });
}
