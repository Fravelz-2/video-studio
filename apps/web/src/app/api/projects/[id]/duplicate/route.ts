import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { projectPosterUrl } from "@/lib/posters/project-poster";
import { duplicateProject } from "@/lib/projects/duplicate-project";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "projects-duplicate");
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;

  const result = await duplicateProject(idCheck.id);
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
