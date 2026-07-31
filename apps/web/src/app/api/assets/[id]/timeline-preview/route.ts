import { createId } from "@video-studio/core";
import {
  absoluteFromStorage,
  appendJobLog,
  prisma,
  timelinePreviewRelPaths,
} from "@video-studio/db";
import { access } from "node:fs/promises";
import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

async function fileReady(rel: string): Promise<boolean> {
  try {
    await access(absoluteFromStorage(rel));
    return true;
  } catch {
    return false;
  }
}

export async function GET(req: Request, { params }: Params) {
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const asset = await prisma.asset.findUnique({ where: { id } });
  if (!asset) {
    return jsonError("not found", 404);
  }

  const url = new URL(req.url);
  const projectIdRaw = url.searchParams.get("projectId")?.trim() || null;

  const rel = timelinePreviewRelPaths(id);
  const needWave = asset.kind === "audio" || asset.kind === "video";
  const needStrip = asset.kind === "video" || asset.kind === "image";

  const waveformReady = needWave ? await fileReady(rel.waveform) : false;
  const filmstripReady = needStrip ? await fileReady(rel.filmstrip) : false;

  const ready =
    (needWave ? waveformReady : true) &&
    (needStrip ? filmstripReady : true) &&
    (needWave || needStrip);

  // Audio only needs waveform; video needs filmstrip (waveform optional).
  const usable =
    asset.kind === "audio"
      ? waveformReady
      : asset.kind === "image"
        ? filmstripReady
        : asset.kind === "video"
          ? filmstripReady
          : false;

  if (usable) {
    return NextResponse.json({
      status: "ready",
      kind: asset.kind,
      waveformUrl: waveformReady
        ? `/api/assets/${id}/timeline/waveform.png`
        : null,
      filmstripUrl: filmstripReady
        ? `/api/assets/${id}/timeline/filmstrip.jpg`
        : null,
    });
  }

  if (!projectIdRaw) {
    return NextResponse.json(
      {
        status: "missing",
        kind: asset.kind,
        error: "projectId required to enqueue preview generation",
      },
      { status: 400 },
    );
  }

  const projectIdCheck = requireSafeId(projectIdRaw, "project id");
  if (!projectIdCheck.ok) return projectIdCheck.response;
  const projectId = projectIdCheck.id;

  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) {
    return jsonError("project not found", 404);
  }

  // Dedup queued/running preview jobs for this asset.
  const recent = await prisma.job.findMany({
    where: {
      projectId,
      type: "preview",
      status: { in: ["queued", "running"] },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const existing = recent.find((j) => {
    try {
      const p = JSON.parse(j.payloadJson) as { assetId?: string };
      return p.assetId === id;
    } catch {
      return false;
    }
  });

  if (existing) {
    return NextResponse.json(
      {
        status: "pending",
        kind: asset.kind,
        jobId: existing.id,
        waveformUrl: null,
        filmstripUrl: null,
      },
      { status: 202 },
    );
  }

  // Side-effecting GET: rate-limit job creation.
  const limited = enforceMutationRateLimit(req, "timeline-preview");
  if (limited) return limited;

  const jobId = createId();
  await prisma.job.create({
    data: {
      id: jobId,
      projectId,
      type: "preview",
      status: "queued",
      progress: 0,
      payloadJson: JSON.stringify({
        assetId: id,
        steps: [{ key: "timeline-preview" }],
      }),
      steps: {
        create: [
          {
            id: createId(),
            key: "timeline-preview",
            status: "queued",
            progress: 0,
            sortOrder: 0,
          },
        ],
      },
    },
  });
  await appendJobLog("job.queued", {
    jobId,
    type: "preview",
    assetId: id,
  });

  return NextResponse.json(
    {
      status: "pending",
      kind: asset.kind,
      jobId,
      waveformUrl: null,
      filmstripUrl: null,
      hint: ready
        ? undefined
        : "Run `pnpm worker` to generate timeline previews",
    },
    { status: 202 },
  );
}
