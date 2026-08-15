import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/**
 * Lightweight poll for StatusBar — only whether a job awaits review.
 * Avoids full project GET (assets + jobs + steps) every N seconds.
 */
export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;
  const projectId = idCheck.id;

  const owned = await prisma.project.findFirst({
    where: { id: projectId, ownerId: auth.principal.userId },
    select: { id: true },
  });
  if (!owned) return jsonError("not found", 404);

  const job = await prisma.job.findFirst({
    where: {
      projectId,
      ownerId: auth.principal.userId,
      status: "awaiting_review",
    },
    select: { id: true },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    awaitingReviewJobId: job?.id ?? null,
  });
}
