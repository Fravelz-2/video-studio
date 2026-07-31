/**
 * Shared sample.mp4 fixture for hermetic smoke scripts.
 */
import { access, mkdir, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

export async function ensureSmokeFixture(repoRoot: string): Promise<string> {
  const fixture = path.join(repoRoot, "storage/fixtures/sample.mp4");
  try {
    await access(fixture);
    return fixture;
  } catch {
    /* generate below */
  }

  const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
  await mkdir(path.dirname(fixture), { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      ffmpeg,
      [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=5",
        "-f",
        "lavfi",
        "-i",
        "color=c=gray:s=1280x720:d=5",
        "-shortest",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        fixture,
      ],
      { stdio: "inherit" },
    );
    child.on("error", (err) => {
      reject(
        new Error(
          `ffmpeg failed to start (${ffmpeg}): ${err.message}. Install FFmpeg or run \`pnpm doctor:env\`.`,
        ),
      );
    });
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              `ffmpeg exited ${code} while generating ${fixture}. Run \`pnpm fixture\` or \`pnpm doctor:env\`.`,
            ),
          ),
    );
  });
  return fixture;
}

/** Fail early when Prisma CLI wrote to prisma/storage but app uses storage/dev.db. */
export async function ensureSmokeDatabase(repoRoot: string): Promise<void> {
  const raw = process.env.DATABASE_URL?.trim();
  let dbFile = path.join(repoRoot, "storage", "dev.db");
  if (raw?.startsWith("file:")) {
    const filePath = raw.slice("file:".length);
    dbFile = path.isAbsolute(filePath)
      ? filePath
      : path.resolve(repoRoot, filePath);
  }
  try {
    const st = await stat(dbFile);
    if (st.size >= 1024) return;
  } catch {
    /* missing */
  }
  smokeFail(
    `SQLite not ready at ${dbFile}`,
    `Run: pnpm db:push:app\n(Or: DATABASE_URL="file:${dbFile}" pnpm db:push — Prisma CLI does not rewrite relative paths like the app)`,
  );
}

export function smokeFail(message: string, detail?: unknown): never {
  console.error(`FAIL ${message}`);
  if (detail !== undefined) console.error(detail);
  process.exit(1);
}

export function smokePass(message: string): void {
  console.log(`PASS ${message}`);
}
