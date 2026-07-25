import {
  resumeJobBodySchema,
  type JobPayload,
  type HighlightCandidate,
} from "@video-studio/core";
import { appendJobLog, prisma } from "@video-studio/db";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** Resume a job paused at awaiting_review with selected highlights. */
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const body = resumeJobBodySchema.parse(await req.json());

  const job = await prisma.job.findUnique({
    where: { id },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  if (!job) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (job.status !== "awaiting_review") {
    return NextResponse.json(
      { error: "job is not awaiting review" },
      { status: 400 },
    );
  }

  let payload: JobPayload;
  try {
    payload = JSON.parse(job.payloadJson) as JobPayload;
  } catch {
    return NextResponse.json({ error: "corrupt payload" }, { status: 400 });
  }

  const selected: HighlightCandidate[] = body.selectedHighlights.map((h) => ({
    start: h.start,
    end: h.end,
    score: h.score ?? 0,
    reason: h.reason ?? "",
  }));

  payload.selectedHighlights = selected;

  // Ensure clip-batch steps are queued
  for (const s of job.steps) {
    if (s.key === "clip-batch" || s.status === "queued") {
      await prisma.jobStep.update({
        where: { id: s.id },
        data: { status: "queued", progress: 0, log: null },
      });
    }
  }

  await prisma.job.update({
    where: { id },
    data: {
      status: "queued",
      error: null,
      finishedAt: null,
      payloadJson: JSON.stringify(payload),
    },
  });
  await appendJobLog("job.resumed", {
    jobId: id,
    clips: selected.length,
  });

  const updated = await prisma.job.findUnique({
    where: { id },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  return NextResponse.json({ job: updated });
}
