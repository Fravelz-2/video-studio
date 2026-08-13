import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";
import { deletePosterFile } from "@/lib/posters/project-poster";
import { templateDetail } from "@/lib/templates/serialize";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "template id");
  if (!idCheck.ok) return idCheck.response;

  const template = await prisma.template.findFirst({
    where: {
      id: idCheck.id,
      OR: [{ origin: "system" }, { ownerId: auth.principal.userId }],
    },
  });
  if (!template) {
    return jsonError("not found", 404);
  }
  return NextResponse.json({ template: templateDetail(template) });
}

export async function DELETE(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "templates-delete", auth.principal.userId);
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "template id");
  if (!idCheck.ok) return idCheck.response;

  const template = await prisma.template.findFirst({
    where: { id: idCheck.id, ownerId: auth.principal.userId },
  });
  if (!template) {
    return jsonError("not found", 404);
  }
  if (template.origin === "system") {
    return jsonError("system template", 403);
  }

  await deletePosterFile(template.posterPath);
  await prisma.template.delete({ where: { id: idCheck.id } });
  return NextResponse.json({ ok: true });
}
