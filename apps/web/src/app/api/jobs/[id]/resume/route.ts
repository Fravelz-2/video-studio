import {
  resumeJobBodySchema,
  type JobPayload,
  type HighlightCandidate,
} from "@video-studio/core";
import { appendJobLog, prisma } from "@video-studio/db";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** Resume a job paused at awaiting_review with selected highlights. */
export async function POST(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "jobs-resume", auth.principal.userId);
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "job id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return jsonError("invalid json", 400);
  }
  const parsed = resumeJobBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }
  const body = parsed.data;

  const job = await prisma.job.findFirst({
    where: { id, ownerId: auth.principal.userId },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  if (!job) {
    return jsonError("not found", 404);
  }
  if (job.status !== "awaiting_review") {
    return jsonError("job is not awaiting review", 400);
  }

  let payload: JobPayload;
  try {
    payload = JSON.parse(job.payloadJson) as JobPayload;
  } catch {
    return jsonError("corrupt payload", 400);
  }

  const selected: HighlightCandidate[] = body.selectedHighlights.map((h) => ({
    start: h.start,
    end: h.end,
    score: h.score ?? 0,
    reason: h.reason ?? "",
  }));

  payload.selectedHighlights = selected;

  await Promise.all(
    job.steps.flatMap((s) =>
      s.key === "clip-batch" || s.status === "queued"
        ? [
            prisma.jobStep.update({
              where: { id: s.id },
              data: { status: "queued", progress: 0, log: null },
            }),
          ]
        : [],
    ),
  );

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
