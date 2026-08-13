import {
  DEFAULT_STUDIO_EXTRAS,
  variablesForBindings,
  type Project,
  type TemplateBinding,
} from "@video-studio/core";
import { ensureSystemUser, prisma, SYSTEM_USER_ID } from "@video-studio/db";

const SYSTEM_PROMO_ID = "tpl_system_promo_url";

function buildPromoSnapshot(): {
  project: Project;
  bindings: TemplateBinding[];
} {
  const now = new Date().toISOString();
  const textId = "sys_promo_text";
  const project: Project = {
    id: "sys_promo_snapshot",
    name: "Promo URL",
    fps: 30,
    width: 1080,
    height: 1920,
    tracks: [],
    assetIds: [],
    markers: [],
    studio: {
      ...DEFAULT_STUDIO_EXTRAS,
      look: {
        ...DEFAULT_STUDIO_EXTRAS.look,
        backgroundKind: "color",
        backgroundColor: "#111111",
        aspectRatio: "9:16",
      },
      canvasElements: [
        {
          id: textId,
          type: "text",
          x: 80,
          y: 800,
          width: 920,
          height: 200,
          rotation: 0,
          opacity: 1,
          zIndex: 1,
          content: "{{texto}}\n{{url}}",
          fontSize: 56,
          fontFamily: "Inter",
          fontWeight: "bold",
          color: "#ffffff",
        },
      ],
    },
    createdAt: now,
    updatedAt: now,
  };

  const bindings: TemplateBinding[] = [
    {
      variableKey: "url",
      target: { kind: "canvasTextContent", elementId: textId },
    },
    {
      variableKey: "texto",
      target: { kind: "canvasTextContent", elementId: textId },
    },
    {
      variableKey: "color",
      target: { kind: "canvasTextColor", elementId: textId },
    },
    { variableKey: "color", target: { kind: "lookBackgroundColor" } },
  ];

  return { project, bindings };
}

/** Idempotent seed for built-in templates. */
export async function ensureSystemTemplates(): Promise<void> {
  await ensureSystemUser();
  const existing = await prisma.template.findUnique({
    where: { id: SYSTEM_PROMO_ID },
  });
  if (existing) return;

  const { project, bindings } = buildPromoSnapshot();
  await prisma.template.create({
    data: {
      id: SYSTEM_PROMO_ID,
      ownerId: SYSTEM_USER_ID,
      name: "Promo URL",
      origin: "system",
      snapshotJson: JSON.stringify(project),
      variablesJson: JSON.stringify(variablesForBindings(bindings)),
      bindingsJson: JSON.stringify(bindings),
      assetIdsJson: JSON.stringify([]),
    },
  });
}
