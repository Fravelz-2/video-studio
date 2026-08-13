import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";
import { prisma } from "@video-studio/db";
import { resolvePosterSourceForProject } from "@/lib/posters/project-poster";
import { absoluteFromStorage } from "@video-studio/db";
import { probeFile } from "@video-studio/media";
import { isVercelRuntime } from "@/lib/native-ffmpeg";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** Media + timing for the Shorts-style cover frame picker. */
export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const row = await prisma.project.findFirst({
    where: { id, ownerId: auth.principal.userId },
    select: { posterAtSec: true },
  });
  if (!row) return jsonError("not found", 404);

  const resolved = await resolvePosterSourceForProject(id);
  if (!resolved) {
    return jsonError("no media for poster", 404);
  }

  let durationSec = resolved.source.durationSec;
  if (
    (durationSec == null || !Number.isFinite(durationSec)) &&
    resolved.source.kind === "video" &&
    !isVercelRuntime()
  ) {
    try {
      const probe = await probeFile(
        absoluteFromStorage(resolved.source.storagePath),
      );
      durationSec = probe.durationSec;
    } catch {
      durationSec = null;
    }
  }

  const posterAtSec = row.posterAtSec ?? resolved.source.suggestedAtSec;

  return NextResponse.json({
    assetId: resolved.source.assetId,
    kind: resolved.source.kind,
    durationSec,
    posterAtSec,
    mediaUrl: `/api/media/${resolved.source.assetId}`,
  });
}
