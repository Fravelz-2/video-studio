import { getPlanLimits } from "@video-studio/core";
import {
  countOwnerProjects,
  countOwnerQueuedOrRunningJobs,
  countOwnerRunningJobs,
  sumOwnerStorageBytes,
} from "@video-studio/db";
import { requirePrincipal } from "@/lib/principal";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { principal } = auth;
  const limits = getPlanLimits(principal.plan);
  const [projects, running, queuedOrRunning, storageBytes] = await Promise.all([
    countOwnerProjects(principal.userId),
    countOwnerRunningJobs(principal.userId),
    countOwnerQueuedOrRunningJobs(principal.userId),
    sumOwnerStorageBytes(principal.userId),
  ]);
  return NextResponse.json({
    user: {
      id: principal.userId,
      email: principal.email,
      displayName: principal.displayName,
      plan: principal.plan,
      kind: principal.kind,
    },
    limits: {
      storageBytes: limits.storageBytes.toString(),
      maxProjects: limits.maxProjects,
      concurrentRenders: limits.concurrentRenders,
      maxQueuedJobs: limits.maxQueuedJobs,
      maxSourceDurationSec: limits.maxSourceDurationSec,
      maxUploadBytes: limits.maxUploadBytes,
    },
    usage: {
      projects,
      runningJobs: running,
      queuedOrRunningJobs: queuedOrRunning,
      storageBytes: storageBytes.toString(),
    },
  });
}
