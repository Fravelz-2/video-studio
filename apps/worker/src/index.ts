/**
 * Job worker stub (P1).
 * P2: poll SQLite Job rows, run probe + silence-cut via @video-studio/media.
 */
import { PRESETS } from "@video-studio/core";
import { assertFfmpegAvailable } from "@video-studio/media";

const POLL_MS = 2000;

async function tick(): Promise<void> {
  // Placeholder: no DB yet. Logs readiness so `pnpm worker` is useful.
  console.log(
    `[worker] idle — ${PRESETS.length} presets loaded; waiting for jobs (P2)`,
  );
}

async function main(): Promise<void> {
  console.log("[worker] Video Studio worker starting…");
  try {
    await assertFfmpegAvailable();
    console.log("[worker] FFmpeg/ffprobe OK");
  } catch (err) {
    console.warn(
      "[worker] FFmpeg not available yet — media steps will fail until installed:",
      err instanceof Error ? err.message : err,
    );
  }

  await tick();
  setInterval(() => {
    void tick();
  }, POLL_MS);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
