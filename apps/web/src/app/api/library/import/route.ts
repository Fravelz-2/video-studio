import {
  createId,
  emptyProbe,
  safeJsonParse,
  type Project,
} from "@video-studio/core";
import {
  assertOwnerCanUpload,
  prisma,
  readLibraryFileBuffer,
  relativeToStorage,
  UnsafeStoragePathError,
  uploadsDir,
} from "@video-studio/db";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { jsonError, planLimitResponse, publicErrorMessage, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";

export const runtime = "nodejs";

const EXT_BY_KIND: Record<string, string> = {
  video: ".mp4",
  audio: ".wav",
  image: ".png",
};

/** Copy a library item into project uploads as a normal Asset. */
export async function POST(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "library-import", auth.principal.userId);
  if (limited) return limited;

  let body: { projectId?: string; relPath?: string };
  try {
    body = (await req.json()) as { projectId?: string; relPath?: string };
  } catch {
    return jsonError("invalid json", 400);
  }

  const projectIdRaw = body.projectId?.trim();
  const relPath = body.relPath?.trim();
  if (!projectIdRaw || !relPath) {
    return jsonError("projectId and relPath required", 400);
  }

  const projectIdCheck = requireSafeId(projectIdRaw, "project id");
  if (!projectIdCheck.ok) return projectIdCheck.response;
  const projectId = projectIdCheck.id;

  const project = await prisma.project.findFirst({
    where: { id: projectId, ownerId: auth.principal.userId },
  });
  if (!project) {
    return jsonError("project not found", 404);
  }

  const timelineParsed = safeJsonParse<Project>(project.timelineJson);
  if (!timelineParsed.ok) {
    return jsonError("corrupt timeline json", 400);
  }

  let file;
  try {
    file = await readLibraryFileBuffer(relPath);
  } catch (err) {
    if (err instanceof UnsafeStoragePathError) {
      return jsonError(publicErrorMessage(err, "invalid path"), 400);
    }
    return jsonError(publicErrorMessage(err, "library file not found"), 404);
  }

  const ext =
    path.extname(file.name).toLowerCase() || EXT_BY_KIND[file.kind] || ".bin";
  const quota = await assertOwnerCanUpload(
    auth.principal.userId,
    auth.principal.plan,
    file.buffer.length,
  );
  if (!quota.ok) return planLimitResponse(quota);

  const id = createId();
  const dir = uploadsDir(id);
  await mkdir(dir, { recursive: true });
  const abs = path.join(dir, `source${ext}`);
  await writeFile(abs, file.buffer);
  const storagePath = relativeToStorage(abs);

  await prisma.asset.create({
    data: {
      id,
      ownerId: auth.principal.userId,
      kind: file.kind,
      originalName: file.name,
      storagePath,
      mimeType: file.mimeType,
      bytes: BigInt(file.buffer.length),
      probeJson: JSON.stringify(emptyProbe()),
    },
  });

  await prisma.projectAsset.create({
    data: { projectId, assetId: id },
  });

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
