import {
  assertDurationWithinPlan,
  createJobBodySchema,
  getPreset,
  createId,
  getPlanLimits,
  safeJsonParse,
  type JobPayload,
} from "@video-studio/core";
import { appendJobLog, assertOwnerCanCreateJob, prisma } from "@video-studio/db";
import { jsonError, planLimitResponse, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "jobs", auth.principal.userId);
  if (limited) return limited;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return jsonError("invalid json", 400);
  }
  const parsed = createJobBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }
  const body = parsed.data;

  const projectIdCheck = requireSafeId(body.projectId, "project id");
  if (!projectIdCheck.ok) return projectIdCheck.response;

  if (body.assetId) {
    const assetIdCheck = requireSafeId(body.assetId, "asset id");
    if (!assetIdCheck.ok) return assetIdCheck.response;
  }

  const project = await prisma.project.findFirst({
    where: { id: projectIdCheck.id, ownerId: auth.principal.userId },
  });
  if (!project) {
    return jsonError("project not found", 404);
  }

  const assetId = body.assetId ?? null;
  if (assetId) {
    const owned = await prisma.asset.findFirst({
      where: { id: assetId, ownerId: auth.principal.userId },
    });
    if (!owned) return jsonError("asset not found", 404);
    const probe = safeJsonParse<{ durationSec?: number }>(owned.probeJson);
    const duration =
      probe.ok && typeof probe.value.durationSec === "number"
        ? probe.value.durationSec
        : null;
    if (duration != null) {
      const dur = assertDurationWithinPlan(
        duration,
        getPlanLimits(auth.principal.plan),
      );
      if (!dur.ok) return planLimitResponse(dur);
    }
  }

  if (
    body.presetId === "prompt-to-video" &&
    process.env.ENABLE_PROMPT_TO_VIDEO !== "1"
  ) {
    return jsonError("preset not found", 404);
  }

  const preset = body.presetId ? getPreset(body.presetId) : undefined;
  let steps =
    body.steps?.map((s) => ({
      key: s.key,
      options: s.options,
    })) ??
    preset?.steps ??
    [];

  if (!steps.length) {
    return jsonError("no steps", 400);
  }

  if (typeof body.bedMusicEnabled === "boolean") {
    steps = steps.map((s) =>
      s.key === "bed-music"
        ? { ...s, options: { ...s.options, enabled: body.bedMusicEnabled } }
        : s,
    );
  }

  if (body.transcribeLanguage) {
    steps = steps.map((s) =>
      s.key === "transcribe"
        ? {
            ...s,
            options: { ...s.options, language: body.transcribeLanguage },
          }
        : s,
    );
  }

  const payload: JobPayload = {
    presetId: body.presetId ?? preset?.id,
    steps,
    exportProfile: body.exportProfile,
    prompt: body.prompt,
    assetId: assetId ?? undefined,
  };

  const queueQuota = await assertOwnerCanCreateJob(
    auth.principal.userId,
    auth.principal.plan,
  );
  if (!queueQuota.ok) return planLimitResponse(queueQuota);

  const jobId = createId();
  await prisma.job.create({
    data: {
      id: jobId,
      ownerId: auth.principal.userId,
      projectId: projectIdCheck.id,
      type: body.type,
      status: "queued",
      progress: 0,
      payloadJson: JSON.stringify(payload),
      steps: {
        create: steps.map((s, i) => ({
          id: createId(),
          key: s.key,
          status: "queued",
          progress: 0,
          sortOrder: i,
        })),
      },
    },
  });
  await appendJobLog("job.queued", { jobId, presetId: payload.presetId });

  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  return NextResponse.json({ job });
}

export async function GET(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const jobs = await prisma.job.findMany({
    where: { ownerId: auth.principal.userId },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  return NextResponse.json({ jobs });
}
