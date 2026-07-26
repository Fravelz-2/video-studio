import {
  createJobBodySchema,
  getPreset,
  createId,
  type JobPayload,
} from "@video-studio/core";
import { appendJobLog, prisma } from "@video-studio/db";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const rl = rateLimit(`jobs:${clientKey(req)}`, {
    limit: 20,
    windowMs: 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "rate limit exceeded" },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSec) },
      },
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const parsed = createJobBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const body = parsed.data;
  const project = await prisma.project.findUnique({
    where: { id: body.projectId },
  });
  if (!project) {
    return NextResponse.json({ error: "project not found" }, { status: 404 });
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
    return NextResponse.json({ error: "no steps" }, { status: 400 });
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
      projectId: body.projectId,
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
