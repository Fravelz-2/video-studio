import { createId, safeJsonParse, type Project } from "@video-studio/core";
import {
  absoluteFromStorage,
  prisma,
  projectPosterRelPath,
  relativeToStorage,
} from "@video-studio/db";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";

function copyName(name: string): string {
  const trimmed = name.trim() || "Proyecto sin título";
  return trimmed.startsWith("Copia de ") ? `${trimmed} (2)` : `Copia de ${trimmed}`;
}

export async function duplicateProject(projectId: string, ownerId: string) {
  const row = await prisma.project.findUnique({
    where: { id: projectId, ownerId },
    include: { assets: true },
  });
  if (!row) {
    return { ok: false as const, error: "not found", status: 404 };
  }

  const parsed = safeJsonParse<Project>(row.timelineJson);
  if (!parsed.ok) {
    return { ok: false as const, error: "corrupt timeline json", status: 400 };
  }

  const newId = createId();
  const name = copyName(row.name);
  const now = new Date().toISOString();
  const timeline: Project = {
    ...parsed.value,
    id: newId,
    name,
    createdAt: now,
    updatedAt: now,
    assetIds: row.assets.map((a) => a.assetId),
  };

  let posterPath: string | null = null;
  let posterAtSec: number | null = row.posterAtSec ?? null;
  if (row.posterPath) {
    try {
      const rel = projectPosterRelPath(newId);
      const outAbs = absoluteFromStorage(rel);
      await mkdir(path.dirname(outAbs), { recursive: true });
      await copyFile(absoluteFromStorage(row.posterPath), outAbs);
      posterPath = relativeToStorage(outAbs);
    } catch {
      posterPath = null;
      posterAtSec = null;
    }
  }

  const project = await prisma.project.create({
    data: {
      id: newId,
      ownerId,
      name,
      fps: row.fps,
      width: row.width,
      height: row.height,
      timelineJson: JSON.stringify(timeline),
      sourceTemplateId: row.sourceTemplateId,
      variableValuesJson: row.variableValuesJson,
      posterPath,
      posterAtSec,
      assets: {
        create: row.assets.map((a) => ({ assetId: a.assetId })),
      },
    },
  });

  return { ok: true as const, project };
}
