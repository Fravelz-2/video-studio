import {
  applyTemplateVariables,
  cloneProjectSnapshot,
  createId,
  remapTemplateBindings,
  safeJsonParse,
  type Project,
  type TemplateVariableValues,
} from "@video-studio/core";
import { prisma, SYSTEM_USER_ID } from "@video-studio/db";
import {
  parseTemplateAssetIds,
  parseTemplateBindings,
} from "@/lib/templates/serialize";

export async function instantiateTemplate(opts: {
  templateId: string;
  ownerId: string;
  name?: string;
  values?: TemplateVariableValues;
}) {
  const template = await prisma.template.findFirst({
    where: {
      id: opts.templateId,
      OR: [{ origin: "system" }, { ownerId: opts.ownerId }],
    },
  });
  if (!template) {
    return { ok: false as const, error: "template not found", status: 404 };
  }

  const snapshot = safeJsonParse<Project>(template.snapshotJson);
  if (!snapshot.ok) {
    return {
      ok: false as const,
      error: "corrupt template snapshot",
      status: 400,
    };
  }

  const values = opts.values ?? {};
  if (values.logo) {
    const asset = await prisma.asset.findFirst({
      where: { id: values.logo, ownerId: opts.ownerId },
    });
    if (!asset) {
      return { ok: false as const, error: "logo asset not found", status: 400 };
    }
    if (asset.kind !== "image") {
      return {
        ok: false as const,
        error: "logo must be an image asset",
        status: 400,
      };
    }
  }
  if (values.video) {
    const asset = await prisma.asset.findFirst({
      where: { id: values.video, ownerId: opts.ownerId },
    });
    if (!asset) {
      return { ok: false as const, error: "video asset not found", status: 400 };
    }
    if (asset.kind !== "video") {
      return {
        ok: false as const,
        error: "video must be a video asset",
        status: 400,
      };
    }
  }

  const newId = createId();
  const newName = opts.name?.trim() || `${template.name} (copia)`;
  const { project: cloned, idMap } = cloneProjectSnapshot(
    snapshot.value,
    newId,
    newName,
  );
  const bindings = remapTemplateBindings(
    parseTemplateBindings(template.bindingsJson),
    idMap,
  );
  const { project: applied, warnings } = applyTemplateVariables(
    cloned,
    bindings,
    values,
  );

  const templateAssetIds = parseTemplateAssetIds(template.assetIdsJson);
  const assetIds = Array.from(
    new Set([...templateAssetIds, ...applied.assetIds]),
  );
  const existingAssets = await prisma.asset.findMany({
    where: {
      id: { in: assetIds },
      OR: [
        { ownerId: opts.ownerId },
        ...(template.origin === "system" ? [{ ownerId: SYSTEM_USER_ID }] : []),
      ],
    },
    select: { id: true },
  });
  const validAssetIds = existingAssets.map((a) => a.id);
  applied.assetIds = validAssetIds;

  const created = await prisma.project.create({
    data: {
      id: newId,
      ownerId: opts.ownerId,
      name: applied.name,
      fps: applied.fps,
      width: applied.width,
      height: applied.height,
      timelineJson: JSON.stringify(applied),
      sourceTemplateId: template.id,
      variableValuesJson: JSON.stringify({
        ...values,
        _bindings: bindings,
      }),
      assets: {
        create: validAssetIds.map((assetId) => ({ assetId })),
      },
    },
  });

  return {
    ok: true as const,
    project: {
      ...applied,
      id: created.id,
      name: created.name,
    },
    warnings,
  };
}
