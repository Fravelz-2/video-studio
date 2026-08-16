export type PlanId = "free" | "pro";

export type PlanLimits = {
  plan: PlanId;
  storageBytes: bigint;
  /** null = unlimited */
  maxProjects: number | null;
  concurrentRenders: number;
  /** Cap enqueue: queued + running. */
  maxQueuedJobs: number;
  /** null = unlimited */
  maxSourceDurationSec: number | null;
  maxUploadBytes: number;
};

export type PlanLimitDenial = {
  ok: false;
  code: "plan_limit";
  plan: PlanId;
  limit: "storage" | "projects" | "duration" | "upload" | "concurrency";
  message: string;
  current?: number | string;
};

export type PlanLimitOk = { ok: true };

export type PlanLimitResult = PlanLimitOk | PlanLimitDenial;

const GIB = BigInt(1024) * BigInt(1024) * BigInt(1024);
export const FREE_STORAGE_BYTES = BigInt(25) * GIB;
export const PRO_STORAGE_BYTES = BigInt(1024) * GIB;
/** Pro single-file cap — large game captures / long takes. */
export const PRO_MAX_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024;
export const FREE_MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

export function normalizePlan(raw: string | null | undefined): PlanId {
  return String(raw ?? "").trim().toLowerCase() === "pro" ? "pro" : "free";
}

export function getPlanLimits(plan: string | null | undefined): PlanLimits {
  const p = normalizePlan(plan);
  if (p === "pro") {
    return {
      plan: "pro",
      storageBytes: PRO_STORAGE_BYTES,
      maxProjects: null,
      concurrentRenders: 3,
      maxQueuedJobs: 20,
      maxSourceDurationSec: 4 * 3600,
      maxUploadBytes: PRO_MAX_UPLOAD_BYTES,
    };
  }
  return {
    plan: "free",
    storageBytes: FREE_STORAGE_BYTES,
    maxProjects: 8,
    concurrentRenders: 1,
    maxQueuedJobs: 3,
    maxSourceDurationSec: 20 * 60,
    maxUploadBytes: FREE_MAX_UPLOAD_BYTES,
  };
}

export function assertStorageFits(
  usedBytes: bigint,
  incomingBytes: bigint,
  limits: PlanLimits,
): PlanLimitResult {
  const next = usedBytes + incomingBytes;
  if (next <= limits.storageBytes) return { ok: true };
  return {
    ok: false,
    code: "plan_limit",
    plan: limits.plan,
    limit: "storage",
    message:
      limits.plan === "pro"
        ? "Almacenamiento Pro agotado (1 TB)."
        : "Cuenta Gratis: límite de 25 GB. Pide Pro al admin.",
    current: usedBytes.toString(),
  };
}

export function assertProjectCountWithinPlan(
  currentCount: number,
  limits: PlanLimits,
): PlanLimitResult {
  if (limits.maxProjects == null || currentCount < limits.maxProjects) {
    return { ok: true };
  }
  return {
    ok: false,
    code: "plan_limit",
    plan: limits.plan,
    limit: "projects",
    message: `Cuenta Gratis: máximo ${limits.maxProjects} proyectos. Pide Pro al admin.`,
    current: currentCount,
  };
}

export function assertDurationWithinPlan(
  durationSec: number,
  limits: PlanLimits,
): PlanLimitResult {
  if (
    limits.maxSourceDurationSec == null ||
    durationSec <= limits.maxSourceDurationSec
  ) {
    return { ok: true };
  }
  const maxMin = Math.round(limits.maxSourceDurationSec / 60);
  return {
    ok: false,
    code: "plan_limit",
    plan: limits.plan,
    limit: "duration",
    message:
      limits.plan === "pro"
        ? `Pro: vídeo máximo ${maxMin} min.`
        : `Cuenta Gratis: vídeo máximo ${maxMin} min. Pide Pro al admin.`,
    current: durationSec,
  };
}

export function assertQueuedJobsWithinPlan(
  currentQueuedOrRunning: number,
  limits: PlanLimits,
): PlanLimitResult {
  if (currentQueuedOrRunning < limits.maxQueuedJobs) return { ok: true };
  return {
    ok: false,
    code: "plan_limit",
    plan: limits.plan,
    limit: "concurrency",
    message:
      limits.plan === "pro"
        ? `Pro: máximo ${limits.maxQueuedJobs} jobs en cola o ejecutándose.`
        : `Cuenta Gratis: máximo ${limits.maxQueuedJobs} jobs en cola o ejecutándose. Pide Pro al admin.`,
    current: currentQueuedOrRunning,
  };
}

export function assertUploadSizeWithinPlan(
  bytes: number,
  limits: PlanLimits,
): PlanLimitResult {
  if (bytes <= limits.maxUploadBytes) return { ok: true };
  const mb = Math.round(limits.maxUploadBytes / (1024 * 1024));
  const pretty =
    mb >= 1024 ? `${Math.round(mb / 1024)} GB` : `${mb} MB`;
  return {
    ok: false,
    code: "plan_limit",
    plan: limits.plan,
    limit: "upload",
    message: `Archivo demasiado grande para el plan (${pretty} máx).`,
    current: bytes,
  };
}
