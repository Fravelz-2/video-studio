/**
 * Create personal (origin: user) Maestros template — branding + up to 4 video slots.
 * UI variables texto/video bind to slot 0 only; batch fills all slots in code.
 * No system/global seed. Idempotent by fixed template id.
 *
 * Usage: cd apps/worker && pnpm exec tsx scripts/create-maestros-user-template.ts
 */
import {
  createId,
  DEFAULT_STUDIO_EXTRAS,
  DEFAULT_TRANSFORM,
  type CanvasElement,
  type Clip,
  type Project,
  type TemplateBinding,
  type TemplateVariable,
  type Track,
} from "@video-studio/core";
import { prisma } from "@video-studio/db";

const TEMPLATE_ID = "tpl_user_maestros_day4";
const COMP_W = 1080;
const COMP_H = 1920;
const SLOT_COUNT = 4;
const SLOT_DURATION = 10;
const TOTAL = SLOT_COUNT * SLOT_DURATION;

/** Reuse assets from seeded Maestros day4 project. */
const ASSETS = {
  asencio: "104a9bd101a2429aaf632280",
  logo: "0cceb60c369245ed9c4f093c",
  verified: "e59bc5ba573b4e469ccdd211",
} as const;

const IDS = {
  videoTrack: "tpl_maestros_v1",
  audioTrack: "tpl_maestros_a1",
  title: (i: number) => (i === 0 ? "tpl_maestros_title" : `tpl_maestros_title_${i}`),
  videoClip: (i: number) =>
    i === 0 ? "tpl_maestros_vclip" : `tpl_maestros_vclip_${i}`,
  audioClip: (i: number) =>
    i === 0 ? "tpl_maestros_aclip" : `tpl_maestros_aclip_${i}`,
} as const;

function pctX(px: number) {
  return (px / COMP_W) * 100;
}
function pctY(px: number) {
  return (px / COMP_H) * 100;
}

function textEl(opts: {
  id?: string;
  content: string;
  xPx: number;
  yPx: number;
  boxWPx: number;
  boxHPx: number;
  fontSize: number;
  color: string;
  weight: "normal" | "medium" | "bold";
  start: number;
  duration: number;
  zIndex: number;
}): CanvasElement {
  return {
    id: opts.id ?? createId(),
    type: "text",
    content: opts.content,
    fontSize: opts.fontSize,
    fontFamily: "Noto Sans",
    fontWeight: opts.weight,
    color: opts.color,
    x: pctX(opts.xPx),
    y: pctY(opts.yPx),
    width: pctX(opts.boxWPx),
    height: pctY(opts.boxHPx),
    rotation: 0,
    opacity: 1,
    zIndex: opts.zIndex,
    visible: true,
    locked: false,
    start: opts.start,
    duration: opts.duration,
  };
}

function imageEl(opts: {
  assetId: string;
  xPx: number;
  yPx: number;
  wPx: number;
  hPx: number;
  start: number;
  duration: number;
  zIndex: number;
}): CanvasElement {
  return {
    id: createId(),
    type: "image",
    category: "branding",
    imagePath: `/api/media/${opts.assetId}`,
    x: pctX(opts.xPx),
    y: pctY(opts.yPx),
    width: pctX(opts.wPx),
    height: pctY(opts.hPx),
    rotation: 0,
    opacity: 1,
    zIndex: opts.zIndex,
    visible: true,
    locked: false,
    start: opts.start,
    duration: opts.duration,
  };
}

function mediaClip(opts: {
  id: string;
  assetId: string;
  start: number;
  duration: number;
  label: string;
}): Clip {
  return {
    id: opts.id,
    assetId: opts.assetId,
    start: opts.start,
    duration: opts.duration,
    in: 0,
    out: opts.duration,
    transform: { ...DEFAULT_TRANSFORM },
    effects: [],
    label: opts.label,
  };
}

function track(
  id: string,
  type: Track["type"],
  name: string,
  clips: Clip[],
): Track {
  return {
    id,
    type,
    name,
    muted: false,
    locked: false,
    hidden: false,
    clips,
  };
}

function buildSnapshot(): {
  project: Project;
  bindings: TemplateBinding[];
  variables: TemplateVariable[];
} {
  const now = new Date().toISOString();
  const videoClips: Clip[] = [];
  const audioClips: Clip[] = [];
  const titleEls: CanvasElement[] = [];

  for (let i = 0; i < SLOT_COUNT; i++) {
    const start = i * SLOT_DURATION;
    videoClips.push(
      mediaClip({
        id: IDS.videoClip(i),
        assetId: ASSETS.asencio,
        start,
        duration: SLOT_DURATION,
        label: `Clip ${i + 1}`,
      }),
    );
    audioClips.push(
      mediaClip({
        id: IDS.audioClip(i),
        assetId: ASSETS.asencio,
        start,
        duration: SLOT_DURATION,
        label: `Audio ${i + 1}`,
      }),
    );
    titleEls.push(
      textEl({
        id: IDS.title(i),
        content: i === 0 ? "{{texto}}" : `Título ${i + 1}`,
        xPx: 270,
        yPx: 409,
        boxWPx: 496,
        boxHPx: 55,
        fontSize: 36,
        color: "#fff8f8",
        weight: "bold",
        start,
        duration: SLOT_DURATION,
        zIndex: 20,
      }),
    );
  }

  const project: Project = {
    id: "snapshot_maestros_user",
    name: "Maestros — título + video",
    fps: 30,
    width: COMP_W,
    height: COMP_H,
    tracks: [
      track(IDS.videoTrack, "video", "V1 · clips", videoClips),
      track(IDS.audioTrack, "audio", "A1 · audio", audioClips),
    ],
    assetIds: [ASSETS.asencio, ASSETS.logo, ASSETS.verified],
    markers: [],
    studio: {
      ...DEFAULT_STUDIO_EXTRAS,
      canvasElements: [
        imageEl({
          assetId: ASSETS.logo,
          xPx: 65,
          yPx: 100,
          wPx: 250,
          hPx: 250,
          start: 0,
          duration: TOTAL,
          zIndex: 5,
        }),
        imageEl({
          assetId: ASSETS.verified,
          xPx: 883,
          yPx: 146,
          wPx: 85,
          hPx: 85,
          start: 0,
          duration: TOTAL,
          zIndex: 6,
        }),
        textEl({
          content: "Maestros del futbol",
          xPx: 347,
          yPx: 147,
          boxWPx: 510,
          boxHPx: 77,
          fontSize: 48,
          color: "#ffffff",
          weight: "normal",
          start: 0,
          duration: TOTAL,
          zIndex: 10,
        }),
        textEl({
          content: "@maestros_del_futbol",
          xPx: 347,
          yPx: 237,
          boxWPx: 416,
          boxHPx: 55,
          fontSize: 32,
          color: "#959595",
          weight: "normal",
          start: 0,
          duration: TOTAL,
          zIndex: 11,
        }),
        ...titleEls,
      ],
      look: {
        ...DEFAULT_STUDIO_EXTRAS.look,
        aspectRatio: "9:16",
        backgroundKind: "color",
        backgroundColor: "#000000",
      },
      mockup: {
        ...DEFAULT_STUDIO_EXTRAS.mockup,
        mockup2dId: "none",
        mockup3dDevice: null,
      },
    },
    createdAt: now,
    updatedAt: now,
  };

  const bindings: TemplateBinding[] = [
    {
      variableKey: "texto",
      target: { kind: "canvasTextContent", elementId: IDS.title(0) },
    },
    {
      variableKey: "video",
      target: {
        kind: "clipAssetId",
        trackId: IDS.videoTrack,
        clipId: IDS.videoClip(0),
      },
    },
    {
      variableKey: "video",
      target: {
        kind: "clipAssetId",
        trackId: IDS.audioTrack,
        clipId: IDS.audioClip(0),
      },
    },
  ];

  const variables: TemplateVariable[] = [
    { key: "texto", type: "string", label: "Texto" },
    { key: "video", type: "assetId", label: "Video" },
  ];

  return { project, bindings, variables };
}

async function main() {
  const missing = await prisma.asset.findMany({
    where: { id: { in: Object.values(ASSETS) } },
    select: { id: true },
  });
  const found = new Set(missing.map((a) => a.id));
  const absent = Object.values(ASSETS).filter((id) => !found.has(id));
  if (absent.length) {
    throw new Error(
      `Missing assets ${absent.join(", ")} — run seed-maestros-day4.ts first`,
    );
  }

  const { project, bindings, variables } = buildSnapshot();
  const existing = await prisma.template.findUnique({
    where: { id: TEMPLATE_ID },
  });

  if (existing) {
    if (existing.origin !== "user") {
      throw new Error(
        `Template ${TEMPLATE_ID} exists with origin=${existing.origin}`,
      );
    }
    await prisma.template.update({
      where: { id: TEMPLATE_ID },
      data: {
        name: "Maestros — título + video",
        snapshotJson: JSON.stringify(project),
        variablesJson: JSON.stringify(variables),
        bindingsJson: JSON.stringify(bindings),
        assetIdsJson: JSON.stringify(project.assetIds),
      },
    });
    console.log(
      JSON.stringify(
        {
          ok: true,
          updated: true,
          templateId: TEMPLATE_ID,
          origin: "user",
          slots: SLOT_COUNT,
        },
        null,
        2,
      ),
    );
    return;
  }

  await prisma.template.create({
    data: {
      id: TEMPLATE_ID,
      name: "Maestros — título + video",
      origin: "user",
      snapshotJson: JSON.stringify(project),
      variablesJson: JSON.stringify(variables),
      bindingsJson: JSON.stringify(bindings),
      assetIdsJson: JSON.stringify(project.assetIds),
    },
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        created: true,
        templateId: TEMPLATE_ID,
        origin: "user",
        slots: SLOT_COUNT,
        variables: variables.map((v) => v.key),
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
