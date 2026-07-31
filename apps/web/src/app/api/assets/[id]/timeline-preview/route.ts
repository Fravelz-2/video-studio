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

async function previewStatus(id: string, assetKind: string) {
  const rel = timelinePreviewRelPaths(id);
  const needWave = assetKind === "audio" || assetKind === "video";
  const needStrip = assetKind === "video" || assetKind === "image";

  const waveformReady = needWave ? await fileReady(rel.waveform) : false;
  const filmstripReady = needStrip ? await fileReady(rel.filmstrip) : false;

  const ready =
    (needWave ? waveformReady : true) &&
    (needStrip ? filmstripReady : true) &&
    (needWave || needStrip);

  // Audio only needs waveform; video needs filmstrip (waveform optional).
  const usable =
    assetKind === "audio"
      ? waveformReady
      : assetKind === "image"
        ? filmstripReady
        : assetKind === "video"
          ? filmstripReady
          : false;

  return { waveformReady, filmstripReady, ready, usable };
}

/** Read-only status check — never enqueues work. */
export async function GET(_req: Request, { params }: Params) {
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const asset = await prisma.asset.findUnique({ where: { id } });
  if (!asset) {
    return jsonError("not found", 404);
  }

  const { waveformReady, filmstripReady, usable } = await previewStatus(
    id,
    asset.kind,
  );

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

  const url = new URL(_req.url);
  const projectIdRaw = url.searchParams.get("projectId")?.trim() || null;
  if (projectIdRaw) {
    const projectIdCheck = requireSafeId(projectIdRaw, "project id");
    if (projectIdCheck.ok) {
      const recent = await prisma.job.findMany({
        where: {
          projectId: projectIdCheck.id,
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
    }
  }

  return NextResponse.json({
    status: "missing",
    kind: asset.kind,
    waveformUrl: null,
    filmstripUrl: null,
  });
}

/** Enqueue timeline preview generation (side-effecting). */
export async function POST(req: Request, { params }: Params) {
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const asset = await prisma.asset.findUnique({ where: { id } });
  if (!asset) {
    return jsonError("not found", 404);
  }

  let projectIdRaw: string | null = null;
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      const body = (await req.json()) as { projectId?: string };
      projectIdRaw = body.projectId?.trim() || null;
    } catch {
      projectIdRaw = null;
    }
  }
  if (!projectIdRaw) {
    const url = new URL(req.url);
    projectIdRaw = url.searchParams.get("projectId")?.trim() || null;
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

  const { waveformReady, filmstripReady, ready, usable } = await previewStatus(
    id,
    asset.kind,
  );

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
