/**
 * Shared sample.mp4 fixture for hermetic smoke scripts.
 */
import { mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { access } from "node:fs/promises";
import { ensureSystemUser, prisma } from "@video-studio/db";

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

/** Fail early when Postgres is unreachable. */
export async function ensureSmokeDatabase(_repoRoot?: string): Promise<void> {
  try {
    await ensureSystemUser();
    await prisma.$queryRawUnsafe("SELECT 1");
  } catch (err) {
    smokeFail(
      "Postgres not ready",
      `Run: docker compose -f docker-compose.postgres.yml up -d && pnpm db:push\n${err instanceof Error ? err.message : err}`,
    );
  }
}

export function smokeFail(message: string, detail?: unknown): never {
  console.error(`FAIL ${message}`);
  if (detail !== undefined) console.error(detail);
  process.exit(1);
}

export function smokePass(message: string): void {
  console.log(`PASS ${message}`);
}
