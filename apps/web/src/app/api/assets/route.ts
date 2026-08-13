import { createId, emptyProbe, safeJsonParse } from "@video-studio/core";
import type { Project } from "@video-studio/core";
import {
  assertOwnerCanAddProject,
  assertOwnerCanUpload,
  prisma,
  relativeToStorage,
  serializeAssetBytes,
  uploadsDir,
} from "@video-studio/db";
import { reconcileUploadMeta } from "@/lib/media-magic";
import { jsonError, planLimitResponse, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const DEFAULT_MAX_UPLOAD_BYTES = 524_288_000; // 500 MiB

const EXT_BY_MIME: Record<
  string,
  { ext: string; kind: "video" | "audio" | "image" | "model" }
> = {
  "video/mp4": { ext: ".mp4", kind: "video" },
  "video/webm": { ext: ".webm", kind: "video" },
  "video/quicktime": { ext: ".mov", kind: "video" },
  "audio/mpeg": { ext: ".mp3", kind: "audio" },
  "audio/mp4": { ext: ".m4a", kind: "audio" },
  "audio/wav": { ext: ".wav", kind: "audio" },
  "audio/x-wav": { ext: ".wav", kind: "audio" },
  "audio/webm": { ext: ".webm", kind: "audio" },
  "image/jpeg": { ext: ".jpg", kind: "image" },
  "image/png": { ext: ".png", kind: "image" },
  "image/webp": { ext: ".webp", kind: "image" },
  "model/gltf-binary": { ext: ".glb", kind: "model" },
  "model/gltf+json": { ext: ".gltf", kind: "model" },
};

const EXT_FALLBACK: Record<
  string,
  { mime: string; kind: "video" | "audio" | "image" | "model" }
> = {
  ".mp4": { mime: "video/mp4", kind: "video" },
  ".webm": { mime: "video/webm", kind: "video" },
  ".mov": { mime: "video/quicktime", kind: "video" },
  ".mp3": { mime: "audio/mpeg", kind: "audio" },
  ".m4a": { mime: "audio/mp4", kind: "audio" },
  ".wav": { mime: "audio/wav", kind: "audio" },
  ".jpg": { mime: "image/jpeg", kind: "image" },
  ".jpeg": { mime: "image/jpeg", kind: "image" },
  ".png": { mime: "image/png", kind: "image" },
  ".webp": { mime: "image/webp", kind: "image" },
  ".glb": { mime: "model/gltf-binary", kind: "model" },
  ".gltf": { mime: "model/gltf+json", kind: "model" },
};

function maxUploadBytes(): number {
  const raw = process.env.MAX_UPLOAD_BYTES;
  if (!raw) return DEFAULT_MAX_UPLOAD_BYTES;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_UPLOAD_BYTES;
}

function resolveUploadMeta(file: File): {
  ext: string;
  kind: "video" | "audio" | "image" | "model";
  mimeType: string;
} | null {
  const ext = path.extname(file.name).toLowerCase();
  if (ext === ".glb" || ext === ".gltf") {
    const byExt = EXT_FALLBACK[ext];
    return { ext, kind: byExt.kind, mimeType: byExt.mime };
  }
  const byMime = EXT_BY_MIME[file.type];
  if (byMime) {
    return { ...byMime, mimeType: file.type };
  }
  const byExt = EXT_FALLBACK[ext];
  if (byExt) {
    return { ext, kind: byExt.kind, mimeType: byExt.mime };
  }
  return null;
}

export async function POST(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "assets", auth.principal.userId);
  if (limited) return limited;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    // Usually truncated by experimental.proxyClientMaxBodySize when proxy.ts
    // buffers /api/* — see next.config.ts. Surface 413 instead of a 500.
    return NextResponse.json(
      {
        error: "failed to parse upload body (file may exceed proxy body limit)",
        maxBytes: maxUploadBytes(),
      },
      { status: 413 },
    );
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return jsonError("file required", 400);
  }

  const uploadQuota = await assertOwnerCanUpload(
    auth.principal.userId,
    auth.principal.plan,
    file.size,
  );
  if (!uploadQuota.ok) return planLimitResponse(uploadQuota);

  const limit = maxUploadBytes();
  if (file.size > limit) {
    return NextResponse.json(
      { error: "file too large", maxBytes: limit },
      { status: 413 },
    );
  }

  const claimed = resolveUploadMeta(file);
  if (!claimed) {
    return jsonError("unsupported media type", 415);
  }

  const existingProjectId = form.get("projectId");
  const linkToProjectRaw =
    typeof existingProjectId === "string" && existingProjectId.length > 0
      ? existingProjectId
      : null;

  let linkToProject: string | null = null;
  let linkedTimeline: Project | null = null;
  if (linkToProjectRaw) {
    const idCheck = requireSafeId(linkToProjectRaw, "project id");
    if (!idCheck.ok) return idCheck.response;
    linkToProject = idCheck.id;

    const project = await prisma.project.findFirst({
      where: { id: linkToProject, ownerId: auth.principal.userId },
    });
    if (!project) {
      return jsonError("project not found", 404);
    }
    const timelineParsed = safeJsonParse<Project>(project.timelineJson);
    if (!timelineParsed.ok) {
      return jsonError("corrupt timeline json", 400);
    }
    linkedTimeline = { ...timelineParsed.value, id: project.id };
  }

  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length > limit) {
    return NextResponse.json(
      { error: "file too large", maxBytes: limit },
      { status: 413 },
    );
  }

  const meta = reconcileUploadMeta(claimed, buf);
  if (!meta) {
    return jsonError("file content does not match declared type", 400);
  }

  const id = createId();
  const dir = uploadsDir(id);
  await mkdir(dir, { recursive: true });
  const abs = path.join(dir, `source${meta.ext}`);
  await writeFile(abs, buf);

  const storagePath = relativeToStorage(abs);
  await prisma.asset.create({
    data: {
      id,
      ownerId: auth.principal.userId,
      kind: meta.kind,
      originalName: file.name,
      storagePath,
      mimeType: meta.mimeType,
      bytes: BigInt(buf.length),
      probeJson: JSON.stringify(emptyProbe()),
    },
  });

  const assetPayload = {
    id,
    kind: meta.kind,
    originalName: file.name,
    storagePath,
    mimeType: meta.mimeType,
    bytes: buf.length,
    probe: emptyProbe(),
  };

  if (linkToProject && linkedTimeline) {
    await prisma.projectAsset.create({
      data: { projectId: linkToProject, assetId: id },
    });
    const assetIds = Array.from(
      new Set([...(linkedTimeline.assetIds ?? []), id]),
    );
    const nextTimeline = { ...linkedTimeline, assetIds };
    await prisma.project.update({
      where: { id: linkToProject },
      data: { timelineJson: JSON.stringify(nextTimeline) },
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
      ownerId: auth.principal.userId,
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

export async function GET(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const assets = await prisma.asset.findMany({
    where: { ownerId: auth.principal.userId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({
    assets: assets.map((a) => ({
      ...a,
      bytes: serializeAssetBytes(a.bytes),
    })),
  });
}
