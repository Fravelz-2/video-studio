import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { duplicateTemplate } from "@/lib/templates/duplicate-template";
import { templateListItem } from "@/lib/templates/serialize";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "templates-duplicate", auth.principal.userId);
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "template id");
  if (!idCheck.ok) return idCheck.response;

  const result = await duplicateTemplate(idCheck.id, auth.principal.userId);
  if (!result.ok) {
    return jsonError(result.error, result.status);
  }

  return NextResponse.json({ template: templateListItem(result.template) });
}
