import { createId, emptyProbe, safeJsonParse, type Project } from "@video-studio/core";
import {
  assertOwnerCanAddProject,
  assertOwnerCanUpload,
  headUserObject,
  prisma,
  readUserObjectPrefix,
  resolveCanonicalUpload,
} from "@video-studio/db";
import { jsonError, planLimitResponse, requireSafeId } from "@/lib/api-response";
import { claimUploadMeta, reconcileUploadMeta } from "@/lib/media-magic";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { NextResponse } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

const bodySchema = z.object({
  assetId: z.string().min(8).max(64),
  storageKey: z.string().min(8).max(500),
  storagePath: z.string().min(1).max(500),
  filename: z.string().min(1).max(240),
  mimeType: z.string().min(1).max(120),
  kind: z.enum(["video", "audio", "image", "model"]),
  bytes: z.number().int().positive().optional(),
  projectId: z.string().min(8).max(64).optional(),
});

export async function POST(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "assets-complete", auth.principal.userId);
  if (limited) return limited;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return jsonError("invalid json", 400);
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, { details: parsed.error.flatten() });
  }
  const body = parsed.data;
  const idCheck = requireSafeId(body.assetId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const canonical = resolveCanonicalUpload({
    userId: auth.principal.userId,
    assetId: idCheck.id,
    filename: body.filename,
  });
  if (body.storageKey !== canonical.storageKey) {
    return jsonError("storage key mismatch", 403);
  }

  const claimed = claimUploadMeta(body.filename, body.mimeType);
  if (!claimed || claimed.kind !== body.kind) {
    return jsonError("unsupported media type", 415);
  }

  const head = await headUserObject(canonical.storageKey);
  if (!head.exists || !head.bytes) {
    return jsonError("upload not found in R2", 400);
  }
  if (body.bytes != null) {
    const delta = Math.abs(head.bytes - body.bytes);
    const slack = Math.max(65_536, Math.floor(body.bytes * 0.02));
    if (delta > slack) {
      return jsonError("upload size mismatch", 400);
    }
  }

  const prefix = await readUserObjectPrefix(canonical.storageKey);
  if (!prefix || !reconcileUploadMeta(claimed, prefix)) {
    return jsonError("unsupported media type", 415);
  }

  const uploadQuota = await assertOwnerCanUpload(
    auth.principal.userId,
    auth.principal.plan,
    head.bytes,
  );
  if (!uploadQuota.ok) return planLimitResponse(uploadQuota);

  let linkToProject: string | null = null;
  let linkedTimeline: Project | null = null;
  if (body.projectId) {
    const pCheck = requireSafeId(body.projectId, "project id");
    if (!pCheck.ok) return pCheck.response;
    const project = await prisma.project.findFirst({
      where: { id: pCheck.id, ownerId: auth.principal.userId },
    });
    if (!project) return jsonError("project not found", 404);
    const timelineParsed = safeJsonParse<Project>(project.timelineJson);
    if (!timelineParsed.ok) return jsonError("corrupt timeline json", 400);
    linkToProject = pCheck.id;
    linkedTimeline = { ...timelineParsed.value, id: project.id };
  }

  await prisma.asset.create({
    data: {
      id: idCheck.id,
      ownerId: auth.principal.userId,
      kind: body.kind,
      originalName: body.filename,
      storagePath: canonical.storagePath,
      storageKey: canonical.storageKey,
      mimeType: body.mimeType,
      bytes: BigInt(head.bytes),
      probeJson: JSON.stringify(emptyProbe()),
    },
  });

  const assetPayload = {
    id: idCheck.id,
    kind: body.kind,
    originalName: body.filename,
    storagePath: canonical.storagePath,
    storageKey: canonical.storageKey,
    mimeType: body.mimeType,
    bytes: head.bytes,
    probe: emptyProbe(),
  };

  if (linkToProject && linkedTimeline) {
    await prisma.projectAsset.create({
      data: { projectId: linkToProject, assetId: idCheck.id },
    });
    const assetIds = Array.from(
      new Set([...(linkedTimeline.assetIds ?? []), idCheck.id]),
    );
    await prisma.project.update({
      where: { id: linkToProject },
      data: {
        timelineJson: JSON.stringify({ ...linkedTimeline, assetIds }),
      },
    });
    return NextResponse.json({ asset: assetPayload, projectId: linkToProject });
  }

  const projectQuota = await assertOwnerCanAddProject(
    auth.principal.userId,
    auth.principal.plan,
  );
  if (!projectQuota.ok) return planLimitResponse(projectQuota);

  const projectId = createId();
  const now = new Date().toISOString();
  const timeline: Project = {
    id: projectId,
    name: body.filename.replace(/\.[^.]+$/, "") || "Untitled",
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [],
    assetIds: [idCheck.id],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };
  await prisma.project.create({
    data: {
      id: projectId,
      ownerId: auth.principal.userId,
      name: timeline.name,
      timelineJson: JSON.stringify(timeline),
    },
  });
  await prisma.projectAsset.create({
    data: { projectId, assetId: idCheck.id },
  });
  return NextResponse.json({ asset: assetPayload, project: timeline });
}
