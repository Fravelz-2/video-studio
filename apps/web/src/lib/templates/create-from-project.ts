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

export async function createTemplateFromProject(opts: {
  projectId: string;
  name?: string;
  bindings?: TemplateBinding[];
}) {
  const row = await prisma.project.findUnique({
    where: { id: opts.projectId },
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

  const template = await prisma.template.create({
    data: {
      id: createId(),
      name,
      origin: "user",
      snapshotJson: JSON.stringify(project),
      variablesJson: JSON.stringify(variables),
      bindingsJson: JSON.stringify(bindings),
      assetIdsJson: JSON.stringify(project.assetIds),
    },
  });

  return { ok: true as const, template };
}
