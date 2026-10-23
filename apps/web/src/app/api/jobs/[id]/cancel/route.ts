import { appendJobLog, prisma } from "@video-studio/db";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "jobs-cancel");
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "job id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const job = await prisma.job.findUnique({ where: { id } });
  if (!job) {
    return jsonError("not found", 404);
  }
  if (job.status === "completed" || job.status === "cancelled") {
    return NextResponse.json({ ok: true, job });
  }
  const updated = await prisma.job.update({
    where: { id },
    data: { status: "cancelled", finishedAt: new Date(), error: "cancelled" },
  });
  await prisma.jobStep.updateMany({
    where: { jobId: id, status: { in: ["queued", "running"] } },
    data: { status: "cancelled" },
  });
  await appendJobLog("job.cancelled", { jobId: id });
  return NextResponse.json({ ok: true, job: updated });
}
