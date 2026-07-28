import {
  createId,
  emptyProbe,
  safeJsonParse,
  type Project,
} from "@video-studio/core";
import {
  assertSafeId,
  prisma,
  readLibraryFileBuffer,
  relativeToStorage,
  UnsafeStoragePathError,
  uploadsDir,
} from "@video-studio/db";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const EXT_BY_KIND: Record<string, string> = {
  video: ".mp4",
  audio: ".wav",
  image: ".png",
};

/** Copy a library item into project uploads as a normal Asset. */
export async function POST(req: Request) {
  let body: { projectId?: string; relPath?: string };
  try {
    body = (await req.json()) as { projectId?: string; relPath?: string };
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const projectId = body.projectId?.trim();
  const relPath = body.relPath?.trim();
  if (!projectId || !relPath) {
    return NextResponse.json(
      { error: "projectId and relPath required" },
      { status: 400 },
    );
  }

  try {
    assertSafeId(projectId);
  } catch {
    return NextResponse.json({ error: "invalid project id" }, { status: 400 });
  }

  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) {
    return NextResponse.json({ error: "project not found" }, { status: 404 });
  }

  let file;
  try {
    file = await readLibraryFileBuffer(relPath);
  } catch (err) {
    if (err instanceof UnsafeStoragePathError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 404 });
  }

  const ext =
    path.extname(file.name).toLowerCase() || EXT_BY_KIND[file.kind] || ".bin";
  const id = createId();
  const dir = uploadsDir(id);
  await mkdir(dir, { recursive: true });
  const abs = path.join(dir, `source${ext}`);
  await writeFile(abs, file.buffer);
  const storagePath = relativeToStorage(abs);

  await prisma.asset.create({
    data: {
      id,
      kind: file.kind,
      originalName: file.name,
      storagePath,
      mimeType: file.mimeType,
      bytes: file.buffer.length,
      probeJson: JSON.stringify(emptyProbe()),
    },
  });

  await prisma.projectAsset.create({
    data: { projectId, assetId: id },
  });

  const timelineParsed = safeJsonParse<Project>(project.timelineJson);
  if (!timelineParsed.ok) {
    return NextResponse.json(
      { error: "corrupt timeline json" },
      { status: 400 },
    );
  }
  const timeline = timelineParsed.value;
  const assetIds = Array.from(new Set([...(timeline.assetIds ?? []), id]));
  const nextTimeline = { ...timeline, assetIds, id: project.id };
  await prisma.project.update({
    where: { id: projectId },
    data: { timelineJson: JSON.stringify(nextTimeline) },
  });

  return NextResponse.json({
    asset: {
      id,
      kind: file.kind,
      originalName: file.name,
      storagePath,
      mimeType: file.mimeType,
      bytes: file.buffer.length,
      probe: emptyProbe(),
    },
    projectId,
    librarySource: file.source,
  });
}
