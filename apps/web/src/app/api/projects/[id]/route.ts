import { patchProjectBodySchema, safeJsonParse } from "@video-studio/core";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import {
  parseStoredBindings,
  parseVariableValues,
} from "@/lib/templates/serialize";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      assets: { include: { asset: true } },
      jobs: {
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { steps: { orderBy: { sortOrder: "asc" } } },
      },
      transcripts: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!project) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const timeline = safeJsonParse<Record<string, unknown>>(project.timelineJson);
  if (!timeline.ok) {
    return NextResponse.json(
      { error: "corrupt timeline json" },
      { status: 400 },
    );
  }

  const assets = [];
  for (const a of project.assets) {
    const probe = safeJsonParse(a.asset.probeJson);
    if (!probe.ok) {
      return NextResponse.json(
        { error: "corrupt asset probe json", assetId: a.asset.id },
        { status: 400 },
      );
    }
    assets.push({ ...a.asset, probe: probe.value });
  }

  let transcript = null;
  if (project.transcripts[0]) {
    const words = safeJsonParse(project.transcripts[0].wordsJson);
    if (!words.ok) {
      return NextResponse.json(
        { error: "corrupt transcript json" },
        { status: 400 },
      );
    }
    transcript = { ...project.transcripts[0], words: words.value };
  }

  return NextResponse.json({
    project: {
      ...timeline.value,
      id: project.id,
      name: project.name,
      fps: project.fps,
      width: project.width,
      height: project.height,
      transcriptId: project.transcriptId,
      sourceTemplateId: project.sourceTemplateId,
      variableValues: parseVariableValues(project.variableValuesJson),
    },
    templateBindings: parseStoredBindings(project.variableValuesJson),
    assets,
    jobs: project.jobs,
    transcript,
  });
}

export async function PATCH(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "projects-patch");
  if (limited) return limited;

  const { id } = await params;
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const parsed = patchProjectBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const body = parsed.data;
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  let timeline = body.timeline;
  if (!timeline) {
    const parsed = safeJsonParse(existing.timelineJson);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: "corrupt timeline json" },
        { status: 400 },
      );
    }
    timeline = parsed.value as typeof body.timeline;
  }

  const updated = await prisma.project.update({
    where: { id },
    data: {
      name: body.name ?? existing.name,
      fps: body.fps ?? existing.fps,
      width: body.width ?? existing.width,
      height: body.height ?? existing.height,
      timelineJson: JSON.stringify(timeline),
    },
  });

  const out = safeJsonParse(updated.timelineJson);
  if (!out.ok) {
    return NextResponse.json(
      { error: "corrupt timeline after save" },
      { status: 500 },
    );
  }
  return NextResponse.json({ project: out.value });
}

export async function DELETE(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "projects-delete");
  if (limited) return limited;

  const { id } = await params;
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  await prisma.project.delete({ where: { id } });
  return NextResponse.json({ ok: true, id });
}
