import {
  applyTemplateVariables,
  applyVariablesBodySchema,
  safeJsonParse,
  type Project,
  type TemplateVariableValues,
} from "@video-studio/core";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import {
  parseStoredBindings,
  parseVariableValues,
} from "@/lib/templates/serialize";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "projects-apply-variables");
  if (limited) return limited;

  const { id } = await params;
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = applyVariablesBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (!existing.sourceTemplateId) {
    return NextResponse.json(
      { error: "project has no source template" },
      { status: 400 },
    );
  }

  const template = await prisma.template.findUnique({
    where: { id: existing.sourceTemplateId },
  });
  if (!template) {
    return NextResponse.json(
      { error: "source template not found" },
      { status: 404 },
    );
  }

  const values = parsed.data.values;
  if (values.logo) {
    const asset = await prisma.asset.findUnique({ where: { id: values.logo } });
    if (!asset) {
      return NextResponse.json(
        { error: "logo asset not found" },
        { status: 400 },
      );
    }
    if (asset.kind !== "image") {
      return NextResponse.json(
        { error: "logo must be an image asset" },
        { status: 400 },
      );
    }
  }

  const timeline = safeJsonParse<Project>(existing.timelineJson);
  if (!timeline.ok) {
    return NextResponse.json(
      { error: "corrupt timeline json" },
      { status: 400 },
    );
  }

  const prevValues = parseVariableValues(existing.variableValuesJson);
  const instanceBindings = parseStoredBindings(existing.variableValuesJson);
  if (!instanceBindings.length) {
    return NextResponse.json(
      { error: "instance bindings missing" },
      { status: 400 },
    );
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
