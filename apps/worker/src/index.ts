import {
  assertLocalPersistenceHealthy,
  configureSqlitePragmas,
  ensureSystemUser,
  formatLocalHealthReport,
  isRemoteDatabaseUrl,
  prisma,
} from "@video-studio/db";
import { claimNextJob, reclaimCrashedJobs, runJob } from "./runner";
import { assertFfmpegAvailable } from "@video-studio/media";
import { PRESETS } from "@video-studio/core";

const POLL_MS = 1500;
const MAX_SLOTS = Math.max(1, Number(process.env.WORKER_SLOTS) || 3);
let inflight = 0;

function assertWorkerDbAllowed(): void {
  if (!isRemoteDatabaseUrl()) return;
  if (process.env.WORKER_ALLOW_REMOTE_DB === "1") {
    console.warn(
      "[worker] WORKER_ALLOW_REMOTE_DB=1 — claiming jobs on remote DB. Pause Railway to avoid dual workers.",
    );
    return;
  }
  console.error(
    "[worker] DATABASE_URL looks remote. Refusing to start (dual claim with Railway).\n" +
      "  Pause Railway, then set WORKER_ALLOW_REMOTE_DB=1, or use local Postgres for worker work.\n" +
      "  See docs/ops/cloud-accounts.md § Local against production.",
  );
  process.exit(1);
}

async function tick(): Promise<void> {
  if (inflight >= MAX_SLOTS) return;
  const jobId = await claimNextJob();
  if (!jobId) return;
  inflight += 1;
  void (async () => {
    try {
      console.log(`[worker] running job ${jobId} (${inflight}/${MAX_SLOTS})`);
      await runJob(jobId);
      console.log(`[worker] finished job ${jobId}`);
    } catch (err) {
      console.error("[worker] job error", err);
    } finally {
      inflight -= 1;
    }
  })();
}

async function main(): Promise<void> {
  console.log("[worker] Video Studio worker starting…");
  console.log(`[worker] ${PRESETS.length} presets available, slots=${MAX_SLOTS}`);

  assertWorkerDbAllowed();
  await ensureSystemUser();
  await configureSqlitePragmas(prisma);
  const health = await assertLocalPersistenceHealthy({
    requireDb: true,
    client: prisma,
  });
  if (!health.ok) {
    console.error("[worker] persistence unhealthy:\n" + formatLocalHealthReport(health));
    console.error("[worker] Fix: docker compose -f docker-compose.postgres.yml up -d && pnpm db:push");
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
    console.error(
      "[worker] FFmpeg missing:",
      err instanceof Error ? err.message : err,
    );
    process.exit(1);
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
