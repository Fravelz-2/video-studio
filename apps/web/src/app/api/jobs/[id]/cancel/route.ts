import { appendJobLog, prisma } from "@video-studio/db";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "jobs-cancel", auth.principal.userId);
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "job id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const job = await prisma.job.findFirst({
    where: { id, ownerId: auth.principal.userId },
  });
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
