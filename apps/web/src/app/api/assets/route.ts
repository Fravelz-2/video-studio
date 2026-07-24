import { createId, emptyProbe } from "@video-studio/core";
import type { Project } from "@video-studio/core";
import { prisma, relativeToStorage, uploadsDir } from "@video-studio/db";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }

  const existingProjectId = form.get("projectId");
  const linkToProject =
    typeof existingProjectId === "string" && existingProjectId.length > 0
      ? existingProjectId
      : null;

  const id = createId();
  const ext = path.extname(file.name) || ".mp4";
  const dir = uploadsDir(id);
  await mkdir(dir, { recursive: true });
  const abs = path.join(dir, `source${ext}`);
  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(abs, buf);

  const kind = file.type.startsWith("audio/")
    ? "audio"
    : file.type.startsWith("image/")
      ? "image"
      : "video";

  const storagePath = relativeToStorage(abs);
  await prisma.asset.create({
    data: {
      id,
      kind,
      originalName: file.name,
      storagePath,
      mimeType: file.type || "application/octet-stream",
      bytes: buf.length,
      probeJson: JSON.stringify(emptyProbe()),
    },
  });

  const assetPayload = {
    id,
    kind,
    originalName: file.name,
    storagePath,
    mimeType: file.type,
    bytes: buf.length,
    probe: emptyProbe(),
  };

  if (linkToProject) {
    const project = await prisma.project.findUnique({ where: { id: linkToProject } });
    if (!project) {
      return NextResponse.json({ error: "project not found" }, { status: 404 });
    }
    await prisma.projectAsset.create({
      data: { projectId: linkToProject, assetId: id },
    });
    const timeline = JSON.parse(project.timelineJson) as Project;
    const assetIds = Array.from(new Set([...(timeline.assetIds ?? []), id]));
    const nextTimeline = { ...timeline, assetIds, id: project.id };
    await prisma.project.update({
      where: { id: linkToProject },
      data: { timelineJson: JSON.stringify(nextTimeline) },
    });
    return NextResponse.json({ asset: assetPayload, projectId: linkToProject });
  }

  const projectId = createId();
  const now = new Date().toISOString();
  const timeline: Project = {
    id: projectId,
    name: file.name.replace(/\.[^.]+$/, "") || "Untitled",
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [],
    assetIds: [id],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };

  await prisma.project.create({
    data: {
      id: projectId,
      name: timeline.name,
      timelineJson: JSON.stringify(timeline),
    },
  });
  await prisma.projectAsset.create({ data: { projectId, assetId: id } });

  return NextResponse.json({
    asset: assetPayload,
    project: timeline,
  });
}

export async function GET() {
  const assets = await prisma.asset.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ assets });
}
