/**
 * Automate / env doctor — checks FFmpeg, Whisper, face detect, music bed.
 * Usage: pnpm exec tsx scripts/doctor-env.ts
 * Exit 0 always for soft warnings; exit 1 only if FFmpeg missing (hard requirement).
 */
import { spawn } from "node:child_process";
import { access, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(
  bin: string,
  args: string[],
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { env: process.env, cwd: ROOT });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => {
      resolve({ code: 127, stdout, stderr: String(err) });
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function ok(msg: string) {
  console.log(`✓ ${msg}`);
}
function warn(msg: string) {
  console.log(`⚠ ${msg}`);
}
function fail(msg: string) {
  console.log(`✗ ${msg}`);
}

async function checkFfmpeg(): Promise<boolean> {
  const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
  const ffprobe = process.env.FFPROBE_PATH ?? "ffprobe";
  const a = await run(ffmpeg, ["-hide_banner", "-version"]);
  const b = await run(ffprobe, ["-hide_banner", "-version"]);
  if (a.code !== 0 || b.code !== 0) {
    fail("FFmpeg/ffprobe not available on PATH (required)");
    return false;
  }
  ok(`FFmpeg ok (${ffmpeg})`);
  return true;
}

async function checkWhisper(): Promise<void> {
  const mode = (process.env.WHISPER_MODE ?? "local").toLowerCase();
  if (mode === "off") {
    warn("WHISPER_MODE=off — Automate captions will be empty (dev only)");
    return;
  }
  ok(`WHISPER_MODE=${mode} (default local)`);
  const py = process.env.PYTHON_PATH ?? process.env.WHISPER_PYTHON ?? "python3";
  const script = path.join(ROOT, "apps/worker/python/transcribe.py");
  try {
    await access(script);
  } catch {
    warn(`Missing ${script}`);
    return;
  }
  const probe = await run(py, [
    "-c",
    "import faster_whisper; print('ok')",
  ]);
  if (probe.code === 0) {
    ok("faster-whisper importable");
    const model = process.env.WHISPER_MODEL ?? "small";
    const device = process.env.WHISPER_DEVICE ?? "cpu";
    ok(`WHISPER_MODEL=${model} WHISPER_DEVICE=${device}`);
  } else {
    warn(
      "faster-whisper not installed — run: pip install -r apps/worker/python/requirements.txt",
    );
  }
}

async function checkFace(): Promise<void> {
  const py = process.env.PYTHON_PATH ?? process.env.WHISPER_PYTHON ?? "python3";
  const probe = await run(py, ["-c", "import cv2; print(cv2.__version__)"]);
  if (probe.code === 0) {
    ok(`opencv face detect ready (${probe.stdout.trim()})`);
  } else {
    warn(
      "opencv-python-headless missing — fit-vertical falls back to center crop",
    );
  }
}

async function checkMusic(): Promise<void> {
  const dir = path.join(ROOT, "storage/music");
  try {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(dir, { recursive: true });
    const files = await readdir(dir);
    const hit = files.find((f) => /\.(mp3|wav|m4a|aac)$/i.test(f));
    if (hit) ok(`bed music: ${hit}`);
    else warn("storage/music/ has no audio — bed-music step will skip (add .mp3/.wav)");
  } catch {
    warn("storage/music/ missing — create it and add a bed track");
  }
}

async function checkResources(): Promise<void> {
  const r2 =
    Boolean(process.env.R2_ACCOUNT_ID?.trim()) &&
    Boolean(process.env.R2_ACCESS_KEY_ID?.trim()) &&
    Boolean(process.env.R2_SECRET_ACCESS_KEY?.trim());
  const bucket = process.env.R2_BUCKET?.trim() || "video-studio-recursos";
  const mode = (process.env.LIBRARY_SOURCE ?? "r2").toLowerCase();
  if (mode === "r2") {
    if (r2) ok(`recursos library R2-only (bucket=${bucket})`);
    else warn("LIBRARY_SOURCE=r2 but R2_* missing in .env");
    return;
  }
  const { homedir } = await import("node:os");
  const root =
    process.env.RESOURCES_ROOT?.trim() ||
    path.join(homedir(), "Videos", "recursos");
  try {
    await access(root);
    ok(`recursos library local override @ ${root}`);
  } catch {
    warn(`recursos local missing (${root})`);
  }
}

async function main() {
  console.log("Video Studio — automate env doctor\n");
  const ffmpegOk = await checkFfmpeg();
  await checkWhisper();
  await checkFace();
  await checkMusic();
  await checkResources();
  console.log("");
  if (!ffmpegOk) {
    process.exit(1);
  }
  process.exit(0);
}

void main();
