import { patchProjectBodySchema, safeJsonParse } from "@video-studio/core";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";
import { deletePosterFile, ensureProjectPoster } from "@/lib/posters/project-poster";
import {
  parseStoredBindings,
  parseVariableValues,
} from "@/lib/templates/serialize";
import { prisma, serializeAssetBytes } from "@video-studio/db";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const project = await prisma.project.findFirst({
    where: { id, ownerId: auth.principal.userId },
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
    return jsonError("not found", 404);
  }

  const timeline = safeJsonParse<Record<string, unknown>>(project.timelineJson);
  if (!timeline.ok) {
    return jsonError("corrupt timeline json", 400);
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
    assets.push({
      ...a.asset,
      bytes: serializeAssetBytes(a.asset.bytes),
      probe: probe.value,
    });
  }

  let transcript = null;
  if (project.transcripts[0]) {
    const words = safeJsonParse(project.transcripts[0].wordsJson);
    if (!words.ok) {
      return jsonError("corrupt transcript json", 400);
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
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "projects-patch", auth.principal.userId);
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
  const parsed = patchProjectBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }
  const body = parsed.data;
  const existing = await prisma.project.findFirst({
    where: { id, ownerId: auth.principal.userId },
  });
  if (!existing) {
    return jsonError("not found", 404);
  }

  let timeline = body.timeline;
  if (!timeline) {
    const parsedTimeline = safeJsonParse(existing.timelineJson);
    if (!parsedTimeline.ok) {
      return jsonError("corrupt timeline json", 400);
    }
    timeline = parsedTimeline.value as typeof body.timeline;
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

  if (!existing.posterPath) {
    void ensureProjectPoster(id);
  }

  const out = safeJsonParse(updated.timelineJson);
  if (!out.ok) {
    return jsonError("corrupt timeline after save", 500);
  }
  return NextResponse.json({ project: out.value });
}

export async function DELETE(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "projects-delete", auth.principal.userId);
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const existing = await prisma.project.findFirst({
    where: { id, ownerId: auth.principal.userId },
  });
  if (!existing) {
    return jsonError("not found", 404);
  }

  await deletePosterFile(existing.posterPath);
  await prisma.project.delete({ where: { id } });
  return NextResponse.json({ ok: true, id });
}
