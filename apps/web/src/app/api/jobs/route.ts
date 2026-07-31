import {
  createJobBodySchema,
  getPreset,
  createId,
  type JobPayload,
} from "@video-studio/core";
import { appendJobLog, prisma } from "@video-studio/db";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const limited = enforceMutationRateLimit(req, "jobs");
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

  const project = await prisma.project.findUnique({
    where: { id: projectIdCheck.id },
  });
  if (!project) {
    return jsonError("project not found", 404);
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
    assetId: body.assetId,
  };

  const jobId = createId();
  await prisma.job.create({
    data: {
      id: jobId,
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

export async function GET() {
  const jobs = await prisma.job.findMany({
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  return NextResponse.json({ jobs });
}
