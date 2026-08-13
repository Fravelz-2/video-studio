import {
  applyTemplateVariables,
  applyVariablesBodySchema,
  safeJsonParse,
  type Project,
  type TemplateVariableValues,
} from "@video-studio/core";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import {
  parseStoredBindings,
  parseVariableValues,
} from "@/lib/templates/serialize";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "projects-apply-variables", auth.principal.userId);
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return jsonError("invalid json", 400);
  }

  const parsed = applyVariablesBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }

  const existing = await prisma.project.findFirst({
    where: { id, ownerId: auth.principal.userId },
  });
  if (!existing) {
    return jsonError("not found", 404);
  }
  if (!existing.sourceTemplateId) {
    return jsonError("project has no source template", 400);
  }

  const template = await prisma.template.findUnique({
    where: { id: existing.sourceTemplateId },
  });
  if (!template) {
    return jsonError("source template not found", 404);
  }

  const values = parsed.data.values;
  if (values.logo) {
    const logoCheck = requireSafeId(values.logo, "logo asset id");
    if (!logoCheck.ok) return logoCheck.response;
    const asset = await prisma.asset.findFirst({
      where: { id: logoCheck.id, ownerId: auth.principal.userId },
    });
    if (!asset) {
      return jsonError("logo asset not found", 400);
    }
    if (asset.kind !== "image") {
      return jsonError("logo must be an image asset", 400);
    }
  }
  if (values.video) {
    const videoCheck = requireSafeId(values.video, "video asset id");
    if (!videoCheck.ok) return videoCheck.response;
    const asset = await prisma.asset.findFirst({
      where: { id: videoCheck.id, ownerId: auth.principal.userId },
    });
    if (!asset) {
      return jsonError("video asset not found", 400);
    }
    if (asset.kind !== "video") {
      return jsonError("video must be a video asset", 400);
    }
  }

  const timeline = safeJsonParse<Project>(existing.timelineJson);
  if (!timeline.ok) {
    return jsonError("corrupt timeline json", 400);
  }

  const prevValues = parseVariableValues(existing.variableValuesJson);
  const instanceBindings = parseStoredBindings(existing.variableValuesJson);
  if (!instanceBindings.length) {
    return jsonError("instance bindings missing", 400);
  }

  const mergedValues: TemplateVariableValues = { ...prevValues, ...values };
  const project: Project = {
    ...timeline.value,
    id: existing.id,
    name: existing.name,
    fps: existing.fps,
    width: existing.width,
    height: existing.height,
  };

  const { project: applied, warnings } = applyTemplateVariables(
    project,
    instanceBindings,
    mergedValues,
  );

  await prisma.project.update({
    where: { id },
    data: {
      timelineJson: JSON.stringify(applied),
      variableValuesJson: JSON.stringify({
        ...mergedValues,
        _bindings: instanceBindings,
      }),
      width: applied.width,
      height: applied.height,
      fps: applied.fps,
      name: applied.name,
    },
  });

  return NextResponse.json({
    project: {
      ...applied,
      id: existing.id,
      name: applied.name,
      sourceTemplateId: existing.sourceTemplateId,
      variableValues: mergedValues,
    },
    warnings,
  });
}
