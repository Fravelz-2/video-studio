import { createProject } from "@/lib/projects/create-project";
import { jsonError, planLimitResponse } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { projectPosterUrl } from "@/lib/posters/project-poster";
import { requirePrincipal } from "@/lib/principal";
import { assertOwnerCanAddProject, prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

const createBodySchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
});

export async function GET(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const projects = await prisma.project.findMany({
    where: { ownerId: auth.principal.userId },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return NextResponse.json({
    projects: projects.map((p) => ({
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
    })),
  });
}

export async function POST(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "projects", auth.principal.userId);
  if (limited) return limited;

  const quota = await assertOwnerCanAddProject(
    auth.principal.userId,
    auth.principal.plan,
  );
  if (!quota.ok) return planLimitResponse(quota);

  let name = "Proyecto sin título";
  try {
    const json = await req.json();
    const parsed = createBodySchema.safeParse(json);
    if (!parsed.success) {
      return jsonError("invalid body", 400, {
        details: parsed.error.flatten(),
      });
    }
    if (parsed.data.name) name = parsed.data.name;
  } catch {
    /* empty body ok */
  }

  const project = await createProject(name, auth.principal.userId);

  return NextResponse.json({ project });
}
