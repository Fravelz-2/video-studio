import { retryJobBodySchema, type JobPayload } from "@video-studio/core";
import { appendJobLog, prisma } from "@video-studio/db";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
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

/** Re-queue a failed job: full pipeline or from a failed step. */
export async function POST(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "jobs-retry");
  if (limited) return limited;

  const { id } = await params;
  let json: unknown = {};
  try {
    json = await req.json();
  } catch {
    json = {};
  }
  const parsed = retryJobBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const body = parsed.data;

  const job = await prisma.job.findUnique({
    where: { id },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  if (!job) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (job.status !== "failed" && job.status !== "cancelled") {
    return NextResponse.json(
      { error: "only failed/cancelled jobs can be retried" },
      { status: 400 },
    );
  }

  const payload = parsePayload(job.payloadJson);

  if (body.mode === "pipeline") {
    await prisma.jobStep.updateMany({
      where: { jobId: id },
      data: { status: "queued", progress: 0, log: null, resultJson: null },
    });
    delete payload.workingPath;
    delete payload.selectedHighlights;
  } else {
    const failed =
      (body.stepId
        ? job.steps.find((s) => s.id === body.stepId)
        : null) ??
      job.steps.find((s) => s.status === "failed") ??
      job.steps.find((s) => s.status !== "completed");
    if (!failed) {
      return NextResponse.json({ error: "no step to retry" }, { status: 400 });
    }
    const fromOrder = failed.sortOrder;
    for (const s of job.steps) {
      if (s.sortOrder >= fromOrder) {
        await prisma.jobStep.update({
          where: { id: s.id },
          data: { status: "queued", progress: 0, log: null, resultJson: null },
        });
      }
    }
  }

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
  await appendJobLog("job.retried", { jobId: id, mode: body.mode });

  const updated = await prisma.job.findUnique({
    where: { id },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  return NextResponse.json({ job: updated });
}
