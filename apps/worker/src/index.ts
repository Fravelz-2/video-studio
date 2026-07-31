import { claimNextJob, reclaimCrashedJobs, runJob } from "./runner";
import { assertFfmpegAvailable } from "@video-studio/media";
import { PRESETS } from "@video-studio/core";

const POLL_MS = 1500;
let busy = false;

async function tick(): Promise<void> {
  if (busy) return;
  const jobId = await claimNextJob();
  if (!jobId) return;
  busy = true;
  try {
    console.log(`[worker] running job ${jobId}`);
    await runJob(jobId);
    console.log(`[worker] finished job ${jobId}`);
  } catch (err) {
    console.error("[worker] job error", err);
  } finally {
    busy = false;
  }
}

async function main(): Promise<void> {
  console.log("[worker] Video Studio worker starting…");
  console.log(`[worker] ${PRESETS.length} presets available`);
  try {
    await assertFfmpegAvailable();
    console.log("[worker] FFmpeg/ffprobe OK");
  } catch (err) {
    console.warn(
      "[worker] FFmpeg missing:",
      err instanceof Error ? err.message : err,
    );
  }
  try {
    const n = await reclaimCrashedJobs();
    if (n > 0) {
      console.log(`[worker] reclaimed ${n} crashed job(s) → queued`);
    }
  } catch (err) {
    console.warn(
      "[worker] reclaim failed:",
      err instanceof Error ? err.message : err,
    );
  }
  setInterval(() => {
    void tick();
  }, POLL_MS);
  void tick();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
