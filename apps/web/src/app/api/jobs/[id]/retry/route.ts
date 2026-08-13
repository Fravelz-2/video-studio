import {
  artifactsFromCompletedSteps,
  retryJobBodySchema,
  type JobPayload,
} from "@video-studio/core";
import { appendJobLog, assertOwnerCanCreateJob, prisma } from "@video-studio/db";
import { jsonError, planLimitResponse, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function parsePayload(raw: string): JobPayload {
  try {
    return JSON.parse(raw) as JobPayload;
  } catch {
    return { steps: [] };
  }
}

function parseStepResult(raw: string | null | undefined): {
  workingPath?: string;
} {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as { workingPath?: string };
  } catch {
    return {};
  }
}

/** Re-queue a failed/cancelled job: full pipeline or from a failed step. */
export async function POST(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "jobs-retry", auth.principal.userId);
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "job id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  let json: unknown = {};
  try {
    json = await req.json();
  } catch {
    json = {};
  }
  const parsed = retryJobBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }
  const body = parsed.data;

  if (body.stepId) {
    const stepCheck = requireSafeId(body.stepId, "step id");
    if (!stepCheck.ok) return stepCheck.response;
  }

  const job = await prisma.job.findFirst({
    where: { id, ownerId: auth.principal.userId },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  if (!job) {
    return jsonError("not found", 404);
  }
  if (job.status !== "failed" && job.status !== "cancelled") {
    return jsonError("only failed/cancelled jobs can be retried", 400);
  }

  const queueQuota = await assertOwnerCanCreateJob(
    auth.principal.userId,
    auth.principal.plan,
  );
  if (!queueQuota.ok) return planLimitResponse(queueQuota);

  const payload = parsePayload(job.payloadJson);
  let retryFromKey: string | null = null;

  if (body.mode === "pipeline") {
    await prisma.jobStep.updateMany({
      where: { jobId: id },
      data: { status: "queued", progress: 0, log: null, resultJson: null },
    });
    delete payload.workingPath;
    delete payload.selectedHighlights;
    await prisma.job.update({
      where: { id },
      data: {
        status: "queued",
        progress: 0,
        error: null,
        finishedAt: null,
        startedAt: null,
        resultJson: null,
        payloadJson: JSON.stringify(payload),
      },
    });
  } else {
    const byId = body.stepId
      ? job.steps.find((s) => s.id === body.stepId)
      : undefined;
    if (body.stepId && !byId) {
      return jsonError("stepId does not belong to this job", 400);
    }
    const failed =
      byId ??
      job.steps.find((s) => s.status === "failed") ??
      job.steps.find((s) => s.status === "cancelled") ??
      job.steps.find((s) => s.status !== "completed");
    if (!failed) {
      return jsonError("no step to retry", 400);
    }
    retryFromKey = failed.key;
    const fromOrder = failed.sortOrder;

    // Resume media from last completed step so retry does not restart from source.
    const prior = job.steps
      .filter((s) => s.sortOrder < fromOrder && s.status === "completed")
      .at(-1);
    const priorPath = parseStepResult(prior?.resultJson).workingPath;
    if (priorPath) {
      payload.workingPath = priorPath;
    } else {
      delete payload.workingPath;
    }

    await Promise.all(
      job.steps.flatMap((s) =>
        s.sortOrder >= fromOrder
          ? [
              prisma.jobStep.update({
                where: { id: s.id },
                data: {
                  status: "queued",
                  progress: 0,
                  log: null,
                  resultJson: null,
                },
              }),
            ]
          : [],
      ),
    );

    const kept = job.steps.filter(
      (s) => s.sortOrder < fromOrder && s.status === "completed",
    );
    const artifacts = artifactsFromCompletedSteps(kept);
    let priorResult: Record<string, unknown> = {};
    try {
      priorResult = job.resultJson
        ? (JSON.parse(job.resultJson) as Record<string, unknown>)
        : {};
    } catch {
      priorResult = {};
    }

    await prisma.job.update({
      where: { id },
      data: {
        status: "queued",
        progress: 0,
        error: null,
        finishedAt: null,
        startedAt: null,
        resultJson: JSON.stringify({
          ...priorResult,
          artifacts,
          workingPath: payload.workingPath,
        }),
        payloadJson: JSON.stringify(payload),
      },
    });
  }

  await appendJobLog("job.retried", {
    jobId: id,
    mode: body.mode,
    stepKey: retryFromKey,
  });

  const updated = await prisma.job.findUnique({
    where: { id },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  return NextResponse.json({ job: updated });
}
