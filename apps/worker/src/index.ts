import {
  absoluteFromStorage,
  assertLocalPersistenceHealthy,
  configureSqlitePragmas,
  formatLocalHealthReport,
  prisma,
  WORKER_HEARTBEAT_REL,
} from "@video-studio/db";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { claimNextJob, reclaimCrashedJobs, runJob } from "./runner";
import { assertFfmpegAvailable } from "@video-studio/media";
import { PRESETS } from "@video-studio/core";

const POLL_MS = 1500;
const HEARTBEAT_MS = 5000;
let busy = false;

/** Lets the web app tell whether a worker is running (see /api/env-status). */
async function writeHeartbeat(): Promise<void> {
  const file = absoluteFromStorage(WORKER_HEARTBEAT_REL);
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(
      file,
      JSON.stringify({ pid: process.pid, busy, at: new Date().toISOString() }),
    );
  } catch (err) {
    console.warn(
      "[worker] heartbeat failed:",
      err instanceof Error ? err.message : err,
    );
  }
}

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

  await configureSqlitePragmas(prisma);
  const health = await assertLocalPersistenceHealthy({
    requireDb: true,
    client: prisma,
  });
  if (!health.ok) {
    console.error("[worker] persistence unhealthy:\n" + formatLocalHealthReport(health));
    console.error("[worker] Fix with: pnpm db:push:app  (backup: pnpm db:backup)");
    process.exit(1);
  }
  if (health.issues.length > 0) {
    console.warn("[worker] persistence warnings:\n" + formatLocalHealthReport(health));
  } else {
    console.log(`[worker] persistence ok — ${health.dbPath}`);
  }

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
  setInterval(() => {
    void writeHeartbeat();
  }, HEARTBEAT_MS);
  void writeHeartbeat();
  void tick();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
