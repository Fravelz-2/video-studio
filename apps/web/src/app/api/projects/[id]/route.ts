import { patchProjectBodySchema } from "@video-studio/core";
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
  return NextResponse.json({
    project: {
      ...JSON.parse(project.timelineJson),
      id: project.id,
      name: project.name,
      fps: project.fps,
      width: project.width,
      height: project.height,
      transcriptId: project.transcriptId,
    },
    assets: project.assets.map((a: { asset: { id: string; originalName: string; bytes: number; probeJson: string; [k: string]: unknown } }) => ({
      ...a.asset,
      probe: JSON.parse(a.asset.probeJson),
    })),
    jobs: project.jobs,
    transcript: project.transcripts[0]
      ? {
          ...project.transcripts[0],
          words: JSON.parse(project.transcripts[0].wordsJson),
        }
      : null,
  });
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const body = patchProjectBodySchema.parse(await req.json());
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const timeline = body.timeline
    ? body.timeline
    : JSON.parse(existing.timelineJson);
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
  return NextResponse.json({
    project: JSON.parse(updated.timelineJson),
  });
}
