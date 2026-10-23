/**
 * Rebuild «Maestros day4» timeline in-place (same project id + assets)
 * with Kdenlive-equivalent texts, branding boxes, and vertical clips.
 *
 * Usage: cd apps/worker && pnpm exec tsx scripts/fix-maestros-day4.ts
 */
import {
  createId,
  DEFAULT_STUDIO_EXTRAS,
  DEFAULT_TRANSFORM,
  type CanvasElement,
  type Clip,
  type Marker,
  type Project,
  type Track,
} from "@video-studio/core";
import { prisma } from "@video-studio/db";

const PROJECT_ID = "a113ab9ca7724e69aa9b8943";
const COMP_W = 1080;
const COMP_H = 1920;

const ASSETS = {
  asencio: "104a9bd101a2429aaf632280",
  keepers: "d24b8bf8894840b49ef58093",
  tshabalala: "eb0a32a4e2854ed0a545aa9f",
  logo: "0cceb60c369245ed9c4f093c",
  verified: "e59bc5ba573b4e469ccdd211",
} as const;

const SEG = {
  asencio: { start: 0, duration: 11.467 },
  keepers: { start: 12.8, duration: 16.533 },
  tshabalala: { start: 31.066, duration: 22.267 },
} as const;

const TOTAL = SEG.tshabalala.start + SEG.tshabalala.duration;

function pctX(px: number) {
  return (px / COMP_W) * 100;
}
function pctY(px: number) {
  return (px / COMP_H) * 100;
}

/** Preview uses fontSize/3 — store sizes like Studio text presets so titles are readable. */
function textEl(opts: {
  content: string;
  /** Effective composition px (local title pos + qtblend offset). */
  xPx: number;
  yPx: number;
  boxWPx: number;
  boxHPx: number;
  /** Preset-like size (48 title, 36 body). */
  fontSize: number;
  color: string;
  weight: "normal" | "medium" | "bold";
  start: number;
  duration: number;
  zIndex: number;
}): CanvasElement {
  return {
    id: createId(),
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

function clip(opts: {
  assetId: string;
  start: number;
  duration: number;
  label: string;
}): Clip {
  return {
    id: createId(),
    assetId: opts.assetId,
    start: opts.start,
    duration: opts.duration,
    in: 0,
    out: opts.duration,
    // Sources are already 9:16 — Studio equivalent of filling the vertical frame.
    transform: { ...DEFAULT_TRANSFORM },
    effects: [],
    label: opts.label,
  };
}

function track(
  type: Track["type"],
  name: string,
  clips: Clip[],
): Track {
  return {
    id: createId(),
    type,
    name,
    muted: false,
    locked: false,
    hidden: false,
    clips,
  };
}

function buildCanvasElements(): CanvasElement[] {
  return [
    // Branding images — qtblend rects from Kdenlive (Studio: canvas image boxes)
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

    // Titles — effective pos = title local + layer qtblend origin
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
    textEl({
      content: "La entrada de Asencio :o",
      xPx: 270,
      yPx: 409,
      boxWPx: 496,
      boxHPx: 55,
      fontSize: 36,
      color: "#fff8f8",
      weight: "bold",
      start: SEG.asencio.start,
      duration: SEG.asencio.duration,
      zIndex: 20,
    }),
    textEl({
      content: '"Tengo que detenerlo"',
      xPx: 317,
      yPx: 1255,
      boxWPx: 453,
      boxHPx: 55,
      fontSize: 36,
      color: "#680003",
      weight: "bold",
      start: 4.5,
      duration: 2.1,
      zIndex: 21,
    }),
    textEl({
      content:
        '"La extraordinaria Copa del Mundo de Mpasi:\n¡Qué clase magistral otra vez esta\nnoche contra Inglaterra!"',
      xPx: 102,
      yPx: 1480,
      boxWPx: 896,
      boxHPx: 165,
      fontSize: 32,
      color: "#fff8f8",
      weight: "bold",
      start: SEG.keepers.start,
      duration: SEG.keepers.duration,
      zIndex: 20,
    }),
    textEl({
      content: "La cabra que abrió\nel Mundial de Sudáfrica 2010",
      xPx: 119,
      yPx: 368,
      boxWPx: 568,
      boxHPx: 110,
      fontSize: 36,
      color: "#fff8f8",
      weight: "bold",
      start: SEG.tshabalala.start,
      duration: SEG.tshabalala.duration,
      zIndex: 20,
    }),
    textEl({
      content: "Sigenos para ver mejores momentos del futbol.",
      xPx: 69,
      yPx: 1463,
      boxWPx: 941,
      boxHPx: 55,
      fontSize: 32,
      color: "#fff8f8",
      weight: "bold",
      start: SEG.tshabalala.start,
      duration: Math.min(22.233, SEG.tshabalala.duration),
      zIndex: 21,
    }),
  ];
}

async function main() {
  const existing = await prisma.project.findUnique({
    where: { id: PROJECT_ID },
  });
  if (!existing) {
    throw new Error(`Project ${PROJECT_ID} not found — run seed-maestros-day4.ts first`);
  }

  const videoClips: Clip[] = [
    clip({
      assetId: ASSETS.asencio,
      start: SEG.asencio.start,
      duration: SEG.asencio.duration,
      label: "Asencio tackle",
    }),
    clip({
      assetId: ASSETS.keepers,
      start: SEG.keepers.start,
      duration: SEG.keepers.duration,
      label: "Mpasi / porteros",
    }),
    clip({
      assetId: ASSETS.tshabalala,
      start: SEG.tshabalala.start,
      duration: SEG.tshabalala.duration,
      label: "Tshabalala 2010",
    }),
  ];
  const audioClips = videoClips.map((c) => ({ ...c, id: createId() }));

  const now = new Date().toISOString();
  const timeline: Project = {
    id: PROJECT_ID,
    name: "Maestros del futbol — day4",
    fps: 30,
    width: COMP_W,
    height: COMP_H,
    tracks: [
      track("video", "V1 · clips", videoClips),
      track("audio", "A1 · audio", audioClips),
    ],
    assetIds: Object.values(ASSETS),
    markers: [
      {
        id: createId(),
        time: SEG.asencio.start,
        label: "Seg 1 · Asencio + textos",
        color: "#a855f7",
        kind: "manual",
      },
      {
        id: createId(),
        time: SEG.keepers.start,
        label: "Seg 2 · Mpasi + quote",
        color: "#a855f7",
        kind: "manual",
      },
      {
        id: createId(),
        time: SEG.tshabalala.start,
        label: "Seg 3 · Tshabalala + CTA",
        color: "#a855f7",
        kind: "manual",
      },
    ] satisfies Marker[],
    studio: {
      ...DEFAULT_STUDIO_EXTRAS,
      canvasElements: buildCanvasElements(),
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
    createdAt: existing.createdAt.toISOString(),
    updatedAt: now,
  };

  await prisma.project.update({
    where: { id: PROJECT_ID },
    data: {
      name: timeline.name,
      fps: timeline.fps,
      width: timeline.width,
      height: timeline.height,
      timelineJson: JSON.stringify(timeline),
    },
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        projectId: PROJECT_ID,
        editUrl: `/edit/${PROJECT_ID}`,
        canvasElements: timeline.studio?.canvasElements?.length ?? 0,
        note: "Hard-refresh the editor if it was already open",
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
