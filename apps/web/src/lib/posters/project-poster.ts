import {
  safeJsonParse,
  type Project,
} from "@video-studio/core";
import {
  absoluteFromStorage,
  prisma,
  projectPosterRelPath,
  relativeToStorage,
  templatePosterRelPath,
} from "@video-studio/db";
import { extractThumbnail, probeFile } from "@video-studio/media";
import {
  isVercelRuntime,
  NATIVE_FFMPEG_UNAVAILABLE,
} from "@/lib/native-ffmpeg";
import { access, copyFile, mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export type PosterSource = {
  assetId: string;
  storagePath: string;
  kind: string;
  /** Full media duration when known. */
  durationSec: number | null;
  /** Suggested absolute media time for auto cover. */
  suggestedAtSec: number;
};

type AssetRow = {
  id: string;
  kind: string;
  storagePath: string;
  probeJson: string;
};

/** Default cover time — similar to Shorts auto-pick (~20% into the clip). */
export function defaultPosterAtSec(durationSec: number | null | undefined): number {
  const dur =
    typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec > 0
      ? durationSec
      : 3;
  return Math.max(0.15, Math.min(dur * 0.2, Math.max(0.2, dur - 0.15)));
}

function probeDuration(asset: AssetRow): number | null {
  try {
    const probe = JSON.parse(asset.probeJson || "{}") as {
      durationSec?: number | null;
    };
    return probe.durationSec ?? null;
  } catch {
    return null;
  }
}

export function findPosterSource(
  timeline: Project,
  assets: AssetRow[],
): PosterSource | null {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const preferTypes = ["video", "overlay"] as const;

  for (const trackType of preferTypes) {
    const tracks = timeline.tracks.filter((t) => t.type === trackType);
    const clips = tracks
      .flatMap((t) => t.clips)
      .slice()
      .sort((a, b) => a.start - b.start);
    for (const clip of clips) {
      const asset = byId.get(clip.assetId);
      if (!asset) continue;
      if (asset.kind !== "video" && asset.kind !== "image") continue;
      const durationSec = probeDuration(asset);
      const span = Math.max(0, clip.out - clip.in);
      const suggestedAtSec =
        asset.kind === "image"
          ? 0
          : Number.isFinite(span) && span > 0
            ? clip.in + defaultPosterAtSec(span)
            : defaultPosterAtSec(durationSec);
      return {
        assetId: asset.id,
        storagePath: asset.storagePath,
        kind: asset.kind,
        durationSec,
        suggestedAtSec,
      };
    }
  }

  for (const asset of assets) {
    if (asset.kind !== "video" && asset.kind !== "image") continue;
    const durationSec = probeDuration(asset);
    return {
      assetId: asset.id,
      storagePath: asset.storagePath,
      kind: asset.kind,
      durationSec,
      suggestedAtSec:
        asset.kind === "image" ? 0 : defaultPosterAtSec(durationSec),
    };
  }

  return null;
}

async function writeCoverJpg(
  sourceAbs: string,
  outAbs: string,
  kind: string,
  atSec: number,
): Promise<void> {
  if (isVercelRuntime()) {
    throw new Error(NATIVE_FFMPEG_UNAVAILABLE);
  }
  await mkdir(path.dirname(outAbs), { recursive: true });
  if (kind === "image") {
    await extractThumbnail(sourceAbs, outAbs, 0);
    return;
  }
  await extractThumbnail(sourceAbs, outAbs, Math.max(0, atSec));
}

export async function resolvePosterSourceForProject(
  projectId: string,
): Promise<{
  source: PosterSource;
  timeline: Project;
} | null> {
  const row = await prisma.project.findUnique({
    where: { id: projectId },
    include: { assets: { include: { asset: true } } },
  });
  if (!row) return null;
  const timeline = safeJsonParse<Project>(row.timelineJson);
  if (!timeline.ok) return null;
  const assets = row.assets.map((a) => a.asset);
  const source = findPosterSource(
    {
      ...timeline.value,
      id: row.id,
      name: row.name,
      fps: row.fps,
      width: row.width,
      height: row.height,
      assetIds: assets.map((a) => a.id),
    },
    assets,
  );
  if (!source) return null;
  return { source, timeline: timeline.value };
}

export async function ensureProjectPoster(
  projectId: string,
  opts?: { atSec?: number; force?: boolean },
): Promise<{
  ok: true;
  posterPath: string;
  posterAtSec: number;
} | { ok: false; error: string; status: number }> {
  const row = await prisma.project.findUnique({
    where: { id: projectId },
    include: { assets: { include: { asset: true } } },
  });
  if (!row) return { ok: false, error: "not found", status: 404 };

  const rel = projectPosterRelPath(projectId);
  const outAbs = absoluteFromStorage(rel);

  if (!opts?.force && row.posterPath) {
    try {
      await access(absoluteFromStorage(row.posterPath));
      return {
        ok: true,
        posterPath: row.posterPath,
        posterAtSec: row.posterAtSec ?? defaultPosterAtSec(null),
      };
    } catch {
      /* regenerate */
    }
  }

  const resolved = await resolvePosterSourceForProject(projectId);
  if (!resolved) {
    return { ok: false, error: "no media for poster", status: 404 };
  }

  let suggested = resolved.source.suggestedAtSec;
  if (
    (!Number.isFinite(suggested) || suggested <= 0) &&
    resolved.source.kind === "video" &&
    !isVercelRuntime()
  ) {
    try {
      const probe = await probeFile(
        absoluteFromStorage(resolved.source.storagePath),
      );
      suggested = defaultPosterAtSec(probe.durationSec);
    } catch {
      suggested = defaultPosterAtSec(null);
    }
  }

  const atSec =
    typeof opts?.atSec === "number" && Number.isFinite(opts.atSec)
      ? Math.max(0, opts.atSec)
      : (row.posterAtSec ?? suggested);

  try {
    await writeCoverJpg(
      absoluteFromStorage(resolved.source.storagePath),
      outAbs,
      resolved.source.kind,
      atSec,
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : "poster extract failed";
    return {
      ok: false,
      error: message,
      status: message === NATIVE_FFMPEG_UNAVAILABLE ? 501 : 500,
    };
  }

  const posterPath = relativeToStorage(outAbs);
  await prisma.project.update({
    where: { id: projectId },
    data: { posterPath, posterAtSec: atSec },
  });

  return { ok: true, posterPath, posterAtSec: atSec };
}

export async function ensureTemplatePoster(
  templateId: string,
  opts?: { atSec?: number; force?: boolean; fromProjectId?: string },
): Promise<{
  ok: true;
  posterPath: string;
  posterAtSec: number;
} | { ok: false; error: string; status: number }> {
  const row = await prisma.template.findUnique({ where: { id: templateId } });
  if (!row) return { ok: false, error: "not found", status: 404 };

  const rel = templatePosterRelPath(templateId);
  const outAbs = absoluteFromStorage(rel);

  if (!opts?.force && row.posterPath) {
    try {
      await access(absoluteFromStorage(row.posterPath));
      return {
        ok: true,
        posterPath: row.posterPath,
        posterAtSec: row.posterAtSec ?? defaultPosterAtSec(null),
      };
    } catch {
      /* regenerate */
    }
  }

  // Prefer copying from a project poster when creating a template.
  if (opts?.fromProjectId) {
    const project = await prisma.project.findUnique({
      where: { id: opts.fromProjectId },
    });
    if (project?.posterPath) {
      try {
        await mkdir(path.dirname(outAbs), { recursive: true });
        await copyFile(absoluteFromStorage(project.posterPath), outAbs);
        const posterPath = relativeToStorage(outAbs);
        const posterAtSec = project.posterAtSec ?? defaultPosterAtSec(null);
        await prisma.template.update({
          where: { id: templateId },
          data: { posterPath, posterAtSec },
        });
        return { ok: true, posterPath, posterAtSec };
      } catch {
        /* fall through to extract */
      }
    }
  }

  const snapshot = safeJsonParse<Project>(row.snapshotJson);
  if (!snapshot.ok) {
    return { ok: false, error: "corrupt snapshot", status: 400 };
  }

  const assetIds = Array.isArray(snapshot.value.assetIds)
    ? snapshot.value.assetIds
    : [];
  const assets = assetIds.length
    ? await prisma.asset.findMany({ where: { id: { in: assetIds } } })
    : [];

  const source = findPosterSource(snapshot.value, assets);
  if (!source) {
    return { ok: false, error: "no media for poster", status: 404 };
  }

  let suggested = source.suggestedAtSec;
  if (
    (!Number.isFinite(suggested) || suggested <= 0) &&
    source.kind === "video" &&
    !isVercelRuntime()
  ) {
    try {
      const probe = await probeFile(absoluteFromStorage(source.storagePath));
      suggested = defaultPosterAtSec(probe.durationSec);
    } catch {
      suggested = defaultPosterAtSec(null);
    }
  }

  const atSec =
    typeof opts?.atSec === "number" && Number.isFinite(opts.atSec)
      ? Math.max(0, opts.atSec)
      : (row.posterAtSec ?? suggested);

  try {
    await writeCoverJpg(
      absoluteFromStorage(source.storagePath),
      outAbs,
      source.kind,
      atSec,
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : "poster extract failed";
    return {
      ok: false,
      error: message,
      status: message === NATIVE_FFMPEG_UNAVAILABLE ? 501 : 500,
    };
  }

  const posterPath = relativeToStorage(outAbs);
  await prisma.template.update({
    where: { id: templateId },
    data: { posterPath, posterAtSec: atSec },
  });

  return { ok: true, posterPath, posterAtSec: atSec };
}

/** Persist a client-composed JPEG (e.g. playhead still) as the project cover. */
export async function writeProjectPosterJpeg(
  projectId: string,
  jpeg: Buffer,
  atSec: number,
): Promise<{
  ok: true;
  posterPath: string;
  posterAtSec: number;
} | { ok: false; error: string; status: number }> {
  const row = await prisma.project.findUnique({ where: { id: projectId } });
  if (!row) return { ok: false, error: "not found", status: 404 };
  if (jpeg.length < 100) {
    return { ok: false, error: "empty image", status: 400 };
  }
  // JPEG SOI marker
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
    return { ok: false, error: "expected jpeg", status: 415 };
  }

  const rel = projectPosterRelPath(projectId);
  const outAbs = absoluteFromStorage(rel);
  await mkdir(path.dirname(outAbs), { recursive: true });
  await writeFile(outAbs, jpeg);

  const posterPath = relativeToStorage(outAbs);
  const posterAtSec =
    typeof atSec === "number" && Number.isFinite(atSec) ? Math.max(0, atSec) : 0;
  await prisma.project.update({
    where: { id: projectId },
    data: { posterPath, posterAtSec },
  });

  return { ok: true, posterPath, posterAtSec };
}

export async function deletePosterFile(relPath: string | null | undefined) {
  if (!relPath) return;
  try {
    await unlink(absoluteFromStorage(relPath));
  } catch {
    /* ignore */
  }
}

export function projectPosterUrl(projectId: string, bust?: string | number | null) {
  const q = bust != null && bust !== "" ? `?v=${encodeURIComponent(String(bust))}` : "";
  return `/api/projects/${projectId}/poster${q}`;
}

export function templatePosterUrl(
  templateId: string,
  bust?: string | number | null,
) {
  const q = bust != null && bust !== "" ? `?v=${encodeURIComponent(String(bust))}` : "";
  return `/api/templates/${templateId}/poster${q}`;
}
