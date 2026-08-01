import {
  absoluteFromStorage,
  prisma,
  timelinePreviewRelPaths,
} from "@video-studio/db";
import {
  generateTimelinePoster,
  generateTimelineWaveform,
} from "@video-studio/media";
import { access } from "node:fs/promises";
import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** In-process lock so parallel clip mounts share one ffmpeg run per asset. */
const inflight = new Map<string, Promise<void>>();

async function fileReady(rel: string): Promise<boolean> {
  try {
    await access(absoluteFromStorage(rel));
    return true;
  } catch {
    return false;
  }
}

type PreviewBits = {
  waveformReady: boolean;
  filmstripReady: boolean;
  /** Enough to paint the primary track for this kind. */
  usable: boolean;
  /** Video needs poster + wave (audio lane reuses the same asset). */
  complete: boolean;
};

async function previewStatus(id: string, assetKind: string): Promise<PreviewBits> {
  const rel = timelinePreviewRelPaths(id);
  const needWave = assetKind === "audio" || assetKind === "video";
  const needStrip = assetKind === "video" || assetKind === "image";

  const waveformReady = needWave ? await fileReady(rel.waveform) : true;
  const filmstripReady = needStrip ? await fileReady(rel.filmstrip) : true;

  const usable =
    assetKind === "audio"
      ? waveformReady
      : assetKind === "image"
        ? filmstripReady
        : assetKind === "video"
          ? filmstripReady
          : false;

  const complete =
    assetKind === "audio"
      ? waveformReady
      : assetKind === "image"
        ? filmstripReady
        : assetKind === "video"
          ? filmstripReady && waveformReady
          : false;

  return {
    waveformReady: needWave ? waveformReady : false,
    filmstripReady: needStrip ? filmstripReady : false,
    usable,
    complete,
  };
}

function readyJson(
  id: string,
  kind: string,
  waveformReady: boolean,
  filmstripReady: boolean,
) {
  return {
    status: "ready" as const,
    kind,
    waveformUrl: waveformReady
      ? `/api/assets/${id}/timeline/waveform.png`
      : null,
    filmstripUrl: filmstripReady
      ? `/api/assets/${id}/timeline/filmstrip.jpg`
      : null,
  };
}

async function generateInline(asset: {
  id: string;
  kind: string;
  storagePath: string;
  probeJson: string;
}): Promise<void> {
  const source = absoluteFromStorage(asset.storagePath);
  const rel = timelinePreviewRelPaths(asset.id);
  const waveformAbs = absoluteFromStorage(rel.waveform);
  const filmstripAbs = absoluteFromStorage(rel.filmstrip);
  const bits = await previewStatus(asset.id, asset.kind);

  let probeDuration: number | null = null;
  try {
    const probe = JSON.parse(asset.probeJson || "{}") as {
      durationSec?: number | null;
    };
    probeDuration = probe.durationSec ?? null;
  } catch {
    /* ignore */
  }

  const atSec =
    probeDuration != null && Number.isFinite(probeDuration) && probeDuration > 0
      ? Math.min(1, Math.max(0, probeDuration * 0.1))
      : 1;

  if (asset.kind === "audio") {
    if (!bits.waveformReady) {
      await generateTimelineWaveform(source, waveformAbs);
    }
    return;
  }

  if (asset.kind === "image") {
    if (!bits.filmstripReady) {
      await generateTimelinePoster(source, filmstripAbs, { isImage: true });
    }
    return;
  }

  if (asset.kind === "video") {
    if (!bits.filmstripReady) {
      await generateTimelinePoster(source, filmstripAbs, { atSec });
    }
    // Waveform for audio tracks that share this video asset.
    if (!bits.waveformReady) {
      try {
        await generateTimelineWaveform(source, waveformAbs);
      } catch {
        /* video without audio stream */
      }
    }
  }
}

function ensureGenerating(asset: {
  id: string;
  kind: string;
  storagePath: string;
  probeJson: string;
}): Promise<void> {
  const existing = inflight.get(asset.id);
  if (existing) return existing;
  const work = generateInline(asset).finally(() => {
    inflight.delete(asset.id);
  });
  inflight.set(asset.id, work);
  return work;
}

async function parseProjectId(req: Request): Promise<string | null> {
  const url = new URL(req.url);
  const projectIdRaw = url.searchParams.get("projectId")?.trim() || null;
  if (projectIdRaw) return projectIdRaw;

  const contentType = req.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) return null;
  try {
    const body = (await req.json()) as { projectId?: string };
    return body.projectId?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Status check; when projectId is present and artifacts are incomplete,
 * generates poster/waveform inline (so the editor works without a separate POST).
 */
export async function GET(req: Request, { params }: Params) {
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const asset = await prisma.asset.findUnique({ where: { id } });
  if (!asset) {
    return jsonError("not found", 404);
  }

  let bits = await previewStatus(id, asset.kind);
  const projectIdRaw = new URL(req.url).searchParams.get("projectId")?.trim();

  if (!bits.complete && projectIdRaw) {
    const projectIdCheck = requireSafeId(projectIdRaw, "project id");
    if (projectIdCheck.ok) {
      const project = await prisma.project.findUnique({
        where: { id: projectIdCheck.id },
      });
      if (project) {
        if (inflight.has(id)) {
          return NextResponse.json(
            {
              status: "pending",
              kind: asset.kind,
              waveformUrl: null,
              filmstripUrl: null,
            },
            { status: 202 },
          );
        }
        try {
          await ensureGenerating(asset);
          bits = await previewStatus(id, asset.kind);
        } catch {
          return NextResponse.json(
            {
              status: "error",
              kind: asset.kind,
              waveformUrl: null,
              filmstripUrl: null,
            },
            { status: 500 },
          );
        }
      }
    }
  }

  if (bits.usable) {
    return NextResponse.json(
      readyJson(id, asset.kind, bits.waveformReady, bits.filmstripReady),
    );
  }

  if (inflight.has(id)) {
    return NextResponse.json(
      {
        status: "pending",
        kind: asset.kind,
        waveformUrl: null,
        filmstripUrl: null,
      },
      { status: 202 },
    );
  }

  return NextResponse.json({
    status: "missing",
    kind: asset.kind,
    waveformUrl: null,
    filmstripUrl: null,
  });
}

/** Generate timeline poster / waveform inline (side-effecting). */
export async function POST(req: Request, { params }: Params) {
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const asset = await prisma.asset.findUnique({ where: { id } });
  if (!asset) {
    return jsonError("not found", 404);
  }

  const projectIdRaw = await parseProjectId(req);
  if (!projectIdRaw) {
    return NextResponse.json(
      {
        status: "missing",
        kind: asset.kind,
        error: "projectId required to generate preview",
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

  const before = await previewStatus(id, asset.kind);
  if (before.complete) {
    return NextResponse.json(
      readyJson(id, asset.kind, before.waveformReady, before.filmstripReady),
    );
  }

  const limited = enforceMutationRateLimit(req, "timeline-preview");
  if (limited) return limited;

  try {
    await ensureGenerating(asset);
  } catch (err) {
    const message = err instanceof Error ? err.message : "preview failed";
    return NextResponse.json(
      {
        status: "error",
        kind: asset.kind,
        error: message,
        waveformUrl: null,
        filmstripUrl: null,
      },
      { status: 500 },
    );
  }

  const after = await previewStatus(id, asset.kind);
  if (!after.usable) {
    return NextResponse.json(
      {
        status: "error",
        kind: asset.kind,
        error: "preview artifacts missing after generation",
        waveformUrl: null,
        filmstripUrl: null,
      },
      { status: 500 },
    );
  }

  return NextResponse.json(
    readyJson(id, asset.kind, after.waveformReady, after.filmstripReady),
  );
}
