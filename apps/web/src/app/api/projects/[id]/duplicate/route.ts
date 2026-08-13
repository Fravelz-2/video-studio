import { NextResponse } from "next/server";
import { jsonError, planLimitResponse, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { projectPosterUrl } from "@/lib/posters/project-poster";
import { duplicateProject } from "@/lib/projects/duplicate-project";
import { requirePrincipal } from "@/lib/principal";
import { assertOwnerCanAddProject } from "@video-studio/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "projects-duplicate", auth.principal.userId);
  if (limited) return limited;

  const quota = await assertOwnerCanAddProject(
    auth.principal.userId,
    auth.principal.plan,
  );
  if (!quota.ok) return planLimitResponse(quota);

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;

  const result = await duplicateProject(idCheck.id, auth.principal.userId);
  if (!result.ok) {
    return jsonError(result.error, result.status);
  }

  const p = result.project;
  return NextResponse.json({
    project: {
      id: p.id,
      name: p.name,
      updatedAt: p.updatedAt,
      width: p.width,
      height: p.height,
      posterAtSec: p.posterAtSec,
      posterUrl: projectPosterUrl(
        p.id,
        p.posterAtSec ?? p.updatedAt.getTime(),
      ),
    },
  });
}
