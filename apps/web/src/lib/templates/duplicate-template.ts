import { createId } from "@video-studio/core";
import {
  absoluteFromStorage,
  prisma,
  relativeToStorage,
  templatePosterRelPath,
} from "@video-studio/db";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";

function copyName(name: string): string {
  const trimmed = name.trim() || "Plantilla";
  return trimmed.startsWith("Copia de ") ? `${trimmed} (2)` : `Copia de ${trimmed}`;
}

export async function duplicateTemplate(templateId: string, ownerId: string) {
  const row = await prisma.template.findFirst({
    where: {
      id: templateId,
      OR: [{ origin: "system" }, { ownerId }],
    },
  });
  if (!row) {
    return { ok: false as const, error: "not found", status: 404 };
  }

  const newId = createId();
  const name = copyName(row.name);

  let posterPath: string | null = null;
  let posterAtSec: number | null = row.posterAtSec ?? null;
  if (row.posterPath) {
    try {
      const rel = templatePosterRelPath(newId);
      const outAbs = absoluteFromStorage(rel);
      await mkdir(path.dirname(outAbs), { recursive: true });
      await copyFile(absoluteFromStorage(row.posterPath), outAbs);
      posterPath = relativeToStorage(outAbs);
    } catch {
      posterPath = null;
      posterAtSec = null;
    }
  }

  const template = await prisma.template.create({
    data: {
      id: newId,
      ownerId,
      name,
      origin: "user",
      snapshotJson: row.snapshotJson,
      variablesJson: row.variablesJson,
      bindingsJson: row.bindingsJson,
      assetIdsJson: row.assetIdsJson,
      posterPath,
      posterAtSec,
    },
  });

  return { ok: true as const, template };
}
