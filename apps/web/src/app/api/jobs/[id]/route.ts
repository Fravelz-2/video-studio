import { safeJsonParse } from "@video-studio/core";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "job id");
  if (!idCheck.ok) return idCheck.response;

  const job = await prisma.job.findFirst({
    where: { id: idCheck.id, ownerId: auth.principal.userId },
    include: { steps: { orderBy: { sortOrder: "asc" } } },
  });
  if (!job) {
    return jsonError("not found", 404);
  }

  const payload = safeJsonParse(job.payloadJson);
  if (!payload.ok) {
    return jsonError("corrupt job payload", 400);
  }

  let result = null;
  if (job.resultJson) {
    const parsed = safeJsonParse(job.resultJson);
    if (!parsed.ok) {
      return jsonError("corrupt job result", 400);
    }
    result = parsed.value;
  }

  return NextResponse.json({
    job: {
      ...job,
      payload: payload.value,
      result,
    },
  });
}
