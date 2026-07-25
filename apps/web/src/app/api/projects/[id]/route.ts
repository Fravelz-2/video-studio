import { patchProjectBodySchema, safeJsonParse } from "@video-studio/core";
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
    },
    assets,
    jobs: project.jobs,
    transcript,
  });
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const body = patchProjectBodySchema.parse(await req.json());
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

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  await prisma.project.delete({ where: { id } });
  return NextResponse.json({ ok: true, id });
}
