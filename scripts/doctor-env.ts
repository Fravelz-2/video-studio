/**
 * Automate / env doctor — checks FFmpeg, Whisper, face detect, music bed, library.
 *
 * Usage:
 *   pnpm doctor:env
 *   pnpm doctor:env:strict   # exit 1 on any warning (CI / preflight)
 *
 * Exit codes:
 *   0 — hard checks passed (warnings may still print)
 *   1 — hard failure, or --strict / DOCTOR_STRICT=1 with warnings
 *
 * Loads repo-root `.env` so PYTHON_PATH / R2_* / WHISPER_* match the worker.
 */
import { spawn } from "node:child_process";
import { access, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
loadEnv({ path: path.join(ROOT, ".env"), quiet: true });

const strict =
  process.argv.includes("--strict") || process.env.DOCTOR_STRICT === "1";

type Level = "ok" | "warn" | "fail";

const counts = { ok: 0, warn: 0, fail: 0 };

/** Hide credentials in doctor output (postgres://user:pass@host/db → host/db). */
function redactDbLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "(unset)";
  try {
    const u = new URL(trimmed);
    if (!/^postgres(ql)?:$/i.test(u.protocol)) return trimmed;
    const host = u.hostname || "(host)";
    const port = u.port && u.port !== "5432" ? `:${u.port}` : "";
    return `${host}${port}${u.pathname || ""}`;
  } catch {
    return trimmed.replace(/\/\/([^/@]+)@/, "//***@");
  }
}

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

function report(level: Level, msg: string) {
  counts[level] += 1;
  const mark = level === "ok" ? "✓" : level === "warn" ? "⚠" : "✗";
  console.log(`${mark} ${msg}`);
}

function getPythonBin(): string {
  return process.env.PYTHON_PATH ?? process.env.WHISPER_PYTHON ?? "python3";
}

async function checkFfmpeg(): Promise<boolean> {
  const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
  const ffprobe = process.env.FFPROBE_PATH ?? "ffprobe";
  const a = await run(ffmpeg, ["-hide_banner", "-version"]);
  const b = await run(ffprobe, ["-hide_banner", "-version"]);
  if (a.code !== 0 || b.code !== 0) {
    const hint =
      a.code === 127 || b.code === 127
        ? ` — not found (${ffmpeg}/${ffprobe}); set FFMPEG_PATH/FFPROBE_PATH in .env`
        : "";
    report("fail", `FFmpeg/ffprobe not available on PATH (required)${hint}`);
    return false;
  }
  const ver = a.stdout.split("\n")[0]?.trim() || ffmpeg;
  report("ok", `FFmpeg ok (${ver})`);
  return true;
}

async function checkPython(): Promise<boolean> {
  const py = getPythonBin();
  const probe = await run(py, ["--version"]);
  if (probe.code !== 0) {
    report(
      "fail",
      `Python not runnable (${py}) — set PYTHON_PATH to a venv with worker deps`,
    );
    return false;
  }
  report("ok", `Python ok (${py}: ${(probe.stdout || probe.stderr).trim()})`);

  const venvPy = path.join(ROOT, ".venv/bin/python3");
  try {
    await access(venvPy);
    if (py === "python3" || py === "python") {
      report(
        "warn",
        `.venv exists at ${venvPy} but PYTHON_PATH is unset — worker may miss packages`,
      );
    }
  } catch {
    /* no local venv */
  }
  return true;
}

async function checkWhisper(pythonOk: boolean): Promise<void> {
  const mode = (process.env.WHISPER_MODE ?? "local").toLowerCase();
  if (mode === "off") {
    report(
      "warn",
      "WHISPER_MODE=off — Automate captions empty; hermetic smokes OK",
    );
    return;
  }
  report("ok", `WHISPER_MODE=${mode}`);
  if (!pythonOk) {
    report("fail", "skipping Whisper import — fix Python first");
    return;
  }

  const script = path.join(ROOT, "apps/worker/python/transcribe.py");
  try {
    await access(script);
  } catch {
    report("fail", `Missing ${script}`);
    return;
  }

  const py = getPythonBin();
  const probe = await run(py, ["-c", "import faster_whisper; print('ok')"]);
  if (probe.code === 0) {
    report("ok", "faster-whisper importable");
    const model = process.env.WHISPER_MODEL ?? "small";
    const device = process.env.WHISPER_DEVICE ?? "cpu";
    report("ok", `WHISPER_MODEL=${model} WHISPER_DEVICE=${device}`);
  } else {
    // Default Automate path requires ASR — treat as hard fail (not a soft warn).
    report(
      "fail",
      `faster-whisper missing for ${py} — pip install -r apps/worker/python/requirements.txt (or WHISPER_MODE=off for empty-transcript tests)`,
    );
  }
}

async function checkFace(pythonOk: boolean): Promise<void> {
  if (!pythonOk) {
    report("warn", "skipping opencv probe — fix Python first");
    return;
  }
  const py = getPythonBin();
  const probe = await run(py, ["-c", "import cv2; print(cv2.__version__)"]);
  if (probe.code === 0) {
    report("ok", `opencv face detect ready (${probe.stdout.trim()})`);
  } else {
    report(
      "warn",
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
    if (hit) report("ok", `bed music: ${hit}`);
    else
      report(
        "warn",
        "storage/music/ has no audio — bed-music step will skip (add .mp3/.wav)",
      );
  } catch {
    report("warn", "storage/music/ missing — create it and add a bed track");
  }
}

async function checkFixture(): Promise<void> {
  const fixture = path.join(ROOT, "storage/fixtures/sample.mp4");
  try {
    await access(fixture);
    report("ok", "smoke fixture storage/fixtures/sample.mp4 present");
  } catch {
    report(
      "warn",
      "storage/fixtures/sample.mp4 missing — smokes will try to generate via ffmpeg (`pnpm fixture`)",
    );
  }
}

async function checkDatabase(): Promise<void> {
  // Relative import: scripts/ is outside package node_modules resolution.
  const { assertLocalPersistenceHealthy, formatLocalHealthReport, prisma } =
    await import("../packages/db/src/index.ts");
  try {
    const reportHealth = await assertLocalPersistenceHealthy({
      requireDb: true,
      client: prisma,
      checkIntegrity: true,
      integrityLimit: 30,
    });
    if (reportHealth.ok && reportHealth.issues.length === 0) {
      report("ok", `Postgres ready (${redactDbLabel(reportHealth.dbPath)})`);
    } else {
      for (const issue of reportHealth.issues) {
        report(issue.level === "fail" ? "fail" : "warn", issue.message);
      }
      if (
        reportHealth.ok &&
        reportHealth.issues.every((i) => i.level !== "fail")
      ) {
        report("ok", `Postgres reachable (${redactDbLabel(reportHealth.dbPath)})`);
      }
    }
    if (!reportHealth.ok) {
      console.log("\n" + formatLocalHealthReport(reportHealth));
      console.log("hint: pnpm db:push:app  |  pnpm db:backup\n");
    }
  } catch (err) {
    report(
      "fail",
      `persistence check failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

function isRemoteDatabaseUrl(raw: string | undefined): boolean {
  const u = String(raw ?? "").trim().toLowerCase();
  if (!u) return false;
  if (u.includes("supabase.com") || u.includes("pooler.supabase")) return true;
  if (
    /@(127\.0\.0\.1|localhost|\[::1\])([:/]|$)/.test(u) ||
    /@127\.0\.0\.1/.test(u) ||
    /@localhost/.test(u)
  ) {
    return false;
  }
  return /@[a-z0-9._-]+([:/]|$)/.test(u);
}

async function checkCloudParity(): Promise<void> {
  const remote = isRemoteDatabaseUrl(process.env.DATABASE_URL);
  const mediaR2 =
    (process.env.MEDIA_BACKEND ?? "local").trim().toLowerCase() === "r2";
  const publishable = Boolean(
    process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY?.trim(),
  );

  if (remote && mediaR2) {
    report(
      "ok",
      "cloud parity profile (remote Postgres + MEDIA_BACKEND=r2) — use Google login; leave jobs to Railway",
    );
  }
  if (remote && publishable) {
    report(
      "warn",
      "NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY set with remote DATABASE_URL — UI may act as system@studio.local instead of your Google account; omit the publishable key for local↔prod parity",
    );
  }
  if (remote && process.env.WORKER_ALLOW_REMOTE_DB !== "1") {
    report(
      "warn",
      "remote DATABASE_URL: do not run `pnpm worker` while Railway is up (set WORKER_ALLOW_REMOTE_DB=1 only after pausing Railway)",
    );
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
    if (r2) report("ok", `recursos library R2-only (bucket=${bucket})`);
    else
      report(
        "warn",
        "LIBRARY_SOURCE=r2 but R2_* missing in .env — `pnpm smoke:library` will fail",
      );
    return;
  }
  const { homedir } = await import("node:os");
  const root =
    process.env.RESOURCES_ROOT?.trim() ||
    path.join(homedir(), "Videos", "recursos");
  try {
    await access(root);
    report("ok", `recursos library local override @ ${root}`);
  } catch {
    report("warn", `recursos local missing (${root})`);
  }
}

async function main() {
  console.log("Video Studio — automate env doctor\n");
  if (strict) console.log("(strict mode: warnings also fail the process)\n");

  const ffmpegOk = await checkFfmpeg();
  const pythonOk = await checkPython();
  await checkWhisper(pythonOk);
  await checkFace(pythonOk);
  await checkMusic();
  await checkFixture();
  await checkDatabase();
  await checkCloudParity();
  await checkResources();

  console.log("");
  console.log(
    `summary: ${counts.ok} ok, ${counts.warn} warn, ${counts.fail} fail`,
  );

  if (counts.fail > 0) {
    console.log(
      "hint: hard fails block Automate ASR / FFmpeg. Fix above, or set WHISPER_MODE=off for hermetic smokes only.",
    );
    process.exit(1);
  }
  if (strict && counts.warn > 0) {
    console.log("hint: re-run without --strict to treat warnings as soft.");
    process.exit(1);
  }
  if (!ffmpegOk) {
    process.exit(1);
  }
  process.exit(0);
}

void main();
