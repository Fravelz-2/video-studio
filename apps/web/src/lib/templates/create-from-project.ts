import {
  createId,
  mergeTemplateBindings,
  safeJsonParse,
  scanTemplatePlaceholders,
  variablesForBindings,
  type Project,
  type TemplateBinding,
} from "@video-studio/core";
import { prisma } from "@video-studio/db";
import { ensureProjectPoster, ensureTemplatePoster } from "@/lib/posters/project-poster";

export async function createTemplateFromProject(opts: {
  projectId: string;
  ownerId: string;
  name?: string;
  bindings?: TemplateBinding[];
  posterAtSec?: number;
}) {
  const row = await prisma.project.findUnique({
    where: { id: opts.projectId, ownerId: opts.ownerId },
    include: { assets: true },
  });
  if (!row) {
    return { ok: false as const, error: "project not found", status: 404 };
  }

  const timeline = safeJsonParse<Project>(row.timelineJson);
  if (!timeline.ok) {
    return { ok: false as const, error: "corrupt timeline json", status: 400 };
  }

  const project: Project = {
    ...timeline.value,
    id: row.id,
    name: row.name,
    fps: row.fps,
    width: row.width,
    height: row.height,
    assetIds: row.assets.map((a) => a.assetId),
  };

  const scanned = scanTemplatePlaceholders(project);
  const bindings = mergeTemplateBindings(scanned, opts.bindings ?? []);
  const variables = variablesForBindings(bindings);
  const name = opts.name?.trim() || `${row.name} (plantilla)`;

  if (
    typeof opts.posterAtSec === "number" &&
    Number.isFinite(opts.posterAtSec)
  ) {
    await ensureProjectPoster(opts.projectId, {
      atSec: opts.posterAtSec,
      force: true,
    });
  } else if (!row.posterPath) {
    await ensureProjectPoster(opts.projectId);
  }

  const template = await prisma.template.create({
    data: {
      id: createId(),
      ownerId: opts.ownerId,
      name,
      origin: "user",
      snapshotJson: JSON.stringify(project),
      variablesJson: JSON.stringify(variables),
      bindingsJson: JSON.stringify(bindings),
      assetIdsJson: JSON.stringify(project.assetIds),
    },
  });

  await ensureTemplatePoster(template.id, {
    force: true,
    fromProjectId: opts.projectId,
    atSec: opts.posterAtSec,
  });

  const fresh = await prisma.template.findUniqueOrThrow({
    where: { id: template.id },
  });

  return { ok: true as const, template: fresh };
}
