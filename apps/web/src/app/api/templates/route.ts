import { createTemplateBodySchema } from "@video-studio/core";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";
import { createTemplateFromProject } from "@/lib/templates/create-from-project";
import { ensureSystemTemplates } from "@/lib/templates/ensure-system";
import { templateListItem } from "@/lib/templates/serialize";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  await ensureSystemTemplates();
  const templates = await prisma.template.findMany({
    where: {
      OR: [{ origin: "system" }, { ownerId: auth.principal.userId }],
    },
    orderBy: [{ origin: "asc" }, { updatedAt: "desc" }],
  });
  return NextResponse.json({
    templates: templates.map(templateListItem),
  });
}

export async function POST(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "templates", auth.principal.userId);
  if (limited) return limited;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return jsonError("invalid json", 400);
  }

  const parsed = createTemplateBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }

  const projectIdCheck = requireSafeId(parsed.data.projectId, "project id");
  if (!projectIdCheck.ok) return projectIdCheck.response;

  const result = await createTemplateFromProject({
    projectId: projectIdCheck.id,
    ownerId: auth.principal.userId,
    name: parsed.data.name,
    bindings: parsed.data.bindings,
    posterAtSec: parsed.data.posterAtSec,
  });
  if (!result.ok) {
    return jsonError(result.error, result.status);
  }

  return NextResponse.json({ template: templateListItem(result.template) });
}
