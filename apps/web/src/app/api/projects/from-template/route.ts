import { fromTemplateBodySchema } from "@video-studio/core";
import { NextResponse } from "next/server";
import { jsonError, planLimitResponse, requireSafeId } from "@/lib/api-response";
import { instantiateTemplate } from "@/lib/templates/instantiate";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { assertOwnerCanAddProject } from "@video-studio/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "projects-from-template", auth.principal.userId);
  if (limited) return limited;
  const quota = await assertOwnerCanAddProject(
    auth.principal.userId,
    auth.principal.plan,
  );
  if (!quota.ok) return planLimitResponse(quota);

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return jsonError("invalid json", 400);
  }

  const parsed = fromTemplateBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }

  const templateIdCheck = requireSafeId(parsed.data.templateId, "template id");
  if (!templateIdCheck.ok) return templateIdCheck.response;

  if (parsed.data.values?.logo) {
    const logoCheck = requireSafeId(parsed.data.values.logo, "logo asset id");
    if (!logoCheck.ok) return logoCheck.response;
  }
  if (parsed.data.values?.video) {
    const videoCheck = requireSafeId(
      parsed.data.values.video,
      "video asset id",
    );
    if (!videoCheck.ok) return videoCheck.response;
  }

  const result = await instantiateTemplate({
    ...parsed.data,
    templateId: templateIdCheck.id,
    ownerId: auth.principal.userId,
  });
  if (!result.ok) {
    return jsonError(result.error, result.status);
  }

  return NextResponse.json({
    project: result.project,
    warnings: result.warnings,
  });
}
