import {
  assertProjectCountWithinPlan,
  assertQueuedJobsWithinPlan,
  assertStorageFits,
  assertUploadSizeWithinPlan,
  getPlanLimits,
  type PlanLimitResult,
  type PlanLimits,
} from "@video-studio/core";
import { prisma } from "./client";

export function limitsForPlan(plan: string | null | undefined): PlanLimits {
  return getPlanLimits(plan);
}

export async function countOwnerProjects(ownerId: string): Promise<number> {
  return prisma.project.count({ where: { ownerId } });
}

export async function countOwnerRunningJobs(ownerId: string): Promise<number> {
  return prisma.job.count({ where: { ownerId, status: "running" } });
}

export async function countOwnerQueuedOrRunningJobs(
  ownerId: string,
): Promise<number> {
  return prisma.job.count({
    where: { ownerId, status: { in: ["queued", "running"] } },
  });
}

export async function assertOwnerCanCreateJob(
  ownerId: string,
  plan: string,
): Promise<PlanLimitResult> {
  const limits = getPlanLimits(plan);
  const n = await countOwnerQueuedOrRunningJobs(ownerId);
  return assertQueuedJobsWithinPlan(n, limits);
}

export async function sumOwnerStorageBytes(ownerId: string): Promise<bigint> {
  const assets = await prisma.asset.aggregate({
    where: { ownerId },
    _sum: { bytes: true },
  });
  return assets._sum.bytes ?? BigInt(0);
}

export async function assertOwnerCanAddProject(
  ownerId: string,
  plan: string,
): Promise<PlanLimitResult> {
  const limits = getPlanLimits(plan);
  const count = await countOwnerProjects(ownerId);
  return assertProjectCountWithinPlan(count, limits);
}

export async function assertOwnerCanUpload(
  ownerId: string,
  plan: string,
  incomingBytes: number,
): Promise<PlanLimitResult> {
  const limits = getPlanLimits(plan);
  const size = assertUploadSizeWithinPlan(incomingBytes, limits);
  if (!size.ok) return size;
  const used = await sumOwnerStorageBytes(ownerId);
  return assertStorageFits(used, BigInt(incomingBytes), limits);
}

export function serializeAssetBytes(bytes: bigint | number): number {
  if (typeof bytes === "number") return bytes;
  const n = Number(bytes);
  return Number.isFinite(n) ? n : 0;
}
