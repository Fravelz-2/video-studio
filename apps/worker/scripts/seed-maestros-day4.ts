/**
 * Seed «Maestros del fútbol — day4» closer to the Kdenlive edit:
 * timed canvas titles, branding rects, clip gaps.
 *
 * Usage: cd apps/worker && pnpm exec tsx scripts/seed-maestros-day4.ts
 */
import {
  createId,
  DEFAULT_STUDIO_EXTRAS,
  DEFAULT_TRANSFORM,
  type AssetProbe,
  type CanvasElement,
  type Clip,
  type Marker,
  type Project,
  type Track,
  type Transform,
} from "@video-studio/core";
import {
  prisma,
  relativeToStorage,
  uploadsDir,
} from "@video-studio/db";
import { probeFile } from "@video-studio/media";
import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";

const CHANNEL = "/home/fravelz/Videos/canales/maestros-del-futbol";
const RAW = path.join(CHANNEL, "projects/day3/raw");
const COMP_W = 1080;
const COMP_H = 1920;

const SOURCES = {
  asencio: path.join(
    RAW,
    "Asencio Tackle 🤯 #yamal #barcelona #foryou #football #footballedits #soccer #viralchallenge #fo.mp4",
  ),
  keepers: path.join(
    RAW,
    "Most of the goalkeepers praised at this FIFA World Cup have only produced one masterclass. Lione.mp4",
  ),
  tshabalala: path.join(
    RAW,
    "Siphiwe Tshabalala scored South Africa’s iconic opening goal of the 2010 FIFA World Cup on June .mp4",
  ),
  logo: path.join(CHANNEL, "branding/logo.png"),
  verified: path.join(CHANNEL, "branding/verificado.png"),
} as const;

/** Kdenlive playlist2 timing (seconds). */
const SEG = {
  asencio: { start: 0, duration: 11.467 },
  keepers: { start: 12.8, duration: 16.533 },
  tshabalala: { start: 31.066, duration: 22.267 },
} as const;

const TOTAL = SEG.tshabalala.start + SEG.tshabalala.duration;

/** Map Kdenlive qtblend rect (x y w h) → clip transform approx. */
function transformFromRect(x: number, y: number, w: number, h: number): Transform {
  const cx = x + w / 2;
  const cy = y + h / 2;
  return {
    ...DEFAULT_TRANSFORM,
    x: ((cx - COMP_W / 2) / COMP_W) * 100,
    y: ((cy - COMP_H / 2) / COMP_H) * 100,
    scaleX: w / COMP_W,
    scaleY: h / COMP_H,
  };
}

/** Kdenlive px → Studio text fontSize (draw-frame scales by frameH/720). */
function studioFontSize(kdenlivePx: number): number {
  return Math.round((kdenlivePx * 720) / COMP_H);
}

function rgbaToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

function textEl(opts: {
  content: string;
  xPx: number;
  yPx: number;
  boxWPx: number;
  boxHPx: number;
  fontPx: number;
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
    fontSize: studioFontSize(opts.fontPx),
    fontFamily: "Noto Sans",
    fontWeight: opts.weight,
    color: opts.color,
    x: (opts.xPx / COMP_W) * 100,
    y: (opts.yPx / COMP_H) * 100,
    width: (opts.boxWPx / COMP_W) * 100,
    height: (opts.boxHPx / COMP_H) * 100,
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
  sourceDuration: number;
  label: string;
  transform?: Clip["transform"];
}): Clip {
  const duration = Math.min(opts.duration, opts.sourceDuration);
  return {
    id: createId(),
    assetId: opts.assetId,
    start: opts.start,
    duration,
    in: 0,
    out: duration,
    transform: { ...(opts.transform ?? DEFAULT_TRANSFORM) },
    effects: [],
    label: opts.label,
  };
}

async function ingestFile(opts: {
  absPath: string;
  kind: "video" | "image";
  originalName: string;
  mimeType: string;
}): Promise<{ id: string; probe: AssetProbe; bytes: number }> {
  const id = createId();
  const ext = path.extname(opts.absPath).toLowerCase() || ".bin";
  const dir = uploadsDir(id);
  await mkdir(dir, { recursive: true });
  const dest = path.join(dir, `source${ext}`);
  await copyFile(opts.absPath, dest);
  const bytes = (await stat(dest)).size;
  const probe =
    opts.kind === "video"
      ? await probeFile(dest)
      : {
          durationSec: null,
          width: null,
          height: null,
          fps: null,
          videoCodec: null,
          audioCodec: null,
        };

  await prisma.asset.create({
    data: {
      id,
      kind: opts.kind,
      originalName: opts.originalName,
      storagePath: relativeToStorage(dest),
      mimeType: opts.mimeType,
      bytes,
      probeJson: JSON.stringify(probe),
    },
  });

  return { id, probe, bytes };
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

/** Titles + branding timing from day4.kdenlive. */
function buildCanvasElements(): CanvasElement[] {
  const els: CanvasElement[] = [
    // Brand chrome — full duration
    textEl({
      content: "Maestros del futbol",
      xPx: 108,
      yPx: 603,
      boxWPx: 510,
      boxHPx: 77,
      fontPx: 56,
      color: rgbaToHex(255, 255, 255),
      weight: "normal",
      start: 0,
      duration: TOTAL,
      zIndex: 10,
    }),
    textEl({
      content: "@maestros_del_futbol",
      xPx: 456,
      yPx: 539,
      boxWPx: 416,
      boxHPx: 55,
      fontPx: 40,
      color: rgbaToHex(149, 149, 149),
      weight: "normal",
      start: 0,
      duration: TOTAL,
      zIndex: 11,
    }),
    // Segment 1 — Asencio
    textEl({
      content: "La entrada de Asencio :o",
      xPx: 270,
      yPx: 361,
      boxWPx: 496,
      boxHPx: 55,
      fontPx: 40,
      color: rgbaToHex(255, 248, 248),
      weight: "bold",
      start: SEG.asencio.start,
      duration: SEG.asencio.duration,
      zIndex: 20,
    }),
    textEl({
      content: '"Tengo que detenerlo"',
      xPx: 300,
      yPx: 677,
      boxWPx: 453,
      boxHPx: 55,
      fontPx: 40,
      color: rgbaToHex(104, 0, 3),
      weight: "bold",
      start: 4.5,
      duration: 2.1,
      zIndex: 21,
    }),
    // Segment 2 — Mpasi
    textEl({
      content:
        '"La extraordinaria Copa del Mundo de Mpasi:\n¡Qué clase magistral otra vez esta\nnoche contra Inglaterra!"',
      xPx: 92,
      yPx: 498,
      boxWPx: 896,
      boxHPx: 165,
      fontPx: 40,
      color: rgbaToHex(255, 248, 248),
      weight: "bold",
      start: SEG.keepers.start,
      duration: SEG.keepers.duration,
      zIndex: 20,
    }),
    // Segment 3 — Tshabalala
    textEl({
      content: "La cabra que abrió\nel Mundial de Sudáfrica 2010",
      xPx: 256,
      yPx: 471,
      boxWPx: 568,
      boxHPx: 110,
      fontPx: 40,
      color: rgbaToHex(255, 248, 248),
      weight: "bold",
      start: SEG.tshabalala.start,
      duration: SEG.tshabalala.duration,
      zIndex: 20,
    }),
    textEl({
      content: "Sigenos para ver mejores momentos del futbol.",
      xPx: 85,
      yPx: 1134,
      boxWPx: 941,
      boxHPx: 55,
      fontPx: 40,
      color: rgbaToHex(255, 248, 248),
      weight: "bold",
      start: SEG.tshabalala.start,
      duration: Math.min(22.233, SEG.tshabalala.duration),
      zIndex: 21,
    }),
  ];
  return els;
}

async function main() {
  const asencio = await ingestFile({
    absPath: SOURCES.asencio,
    kind: "video",
    originalName: "asencio-tackle.mp4",
    mimeType: "video/mp4",
  });
  const keepers = await ingestFile({
    absPath: SOURCES.keepers,
    kind: "video",
    originalName: "keepers-mpasi.mp4",
    mimeType: "video/mp4",
  });
  const tshabalala = await ingestFile({
    absPath: SOURCES.tshabalala,
    kind: "video",
    originalName: "tshabalala-2010.mp4",
    mimeType: "video/mp4",
  });
  const logo = await ingestFile({
    absPath: SOURCES.logo,
    kind: "image",
    originalName: "logo.png",
    mimeType: "image/png",
  });
  const verified = await ingestFile({
    absPath: SOURCES.verified,
    kind: "image",
    originalName: "verificado.png",
    mimeType: "image/png",
  });

  const dAsencio = asencio.probe.durationSec ?? SEG.asencio.duration;
  const dKeepers = keepers.probe.durationSec ?? SEG.keepers.duration;
  const dTsha = tshabalala.probe.durationSec ?? SEG.tshabalala.duration;

  // Bin qtblend approx for each raw clip (from day4.kdenlive main_bin).
  const videoClips: Clip[] = [
    clip({
      assetId: asencio.id,
      start: SEG.asencio.start,
      duration: SEG.asencio.duration,
      sourceDuration: dAsencio,
      label: "Asencio tackle",
      transform: transformFromRect(40, 260, 1008, 1740),
    }),
    clip({
      assetId: keepers.id,
      start: SEG.keepers.start,
      duration: SEG.keepers.duration,
      sourceDuration: dKeepers,
      label: "Mpasi / porteros",
      transform: transformFromRect(47, -40, 979, 1920),
    }),
    clip({
      assetId: tshabalala.id,
      start: SEG.tshabalala.start,
      duration: SEG.tshabalala.duration,
      sourceDuration: dTsha,
      label: "Tshabalala 2010",
      transform: transformFromRect(33, 0, 1013, 1920),
    }),
  ];

  const audioClips: Clip[] = videoClips.map((c) => ({
    ...c,
    id: createId(),
    transform: { ...DEFAULT_TRANSFORM },
  }));

  // Logo 65,100,250,250 · Verificado 883,146,85,85
  const overlayClips: Clip[] = [
    clip({
      assetId: logo.id,
      start: 0,
      duration: TOTAL,
      sourceDuration: TOTAL,
      label: "Logo",
      transform: transformFromRect(65, 100, 250, 250),
    }),
    clip({
      assetId: verified.id,
      start: 0,
      duration: TOTAL,
      sourceDuration: TOTAL,
      label: "Verificado",
      transform: transformFromRect(883, 146, 85, 85),
    }),
  ];

  const canvasElements = buildCanvasElements();

  const markers: Marker[] = [
    {
      id: createId(),
      time: SEG.asencio.start,
      label: "Seg 1 · Asencio",
      color: "#f8f8f8",
      kind: "manual",
    },
    {
      id: createId(),
      time: SEG.keepers.start,
      label: "Seg 2 · Mpasi",
      color: "#f8f8f8",
      kind: "manual",
    },
    {
      id: createId(),
      time: SEG.tshabalala.start,
      label: "Seg 3 · Tshabalala",
      color: "#f8f8f8",
      kind: "manual",
    },
  ];

  const projectId = createId();
  const now = new Date().toISOString();
  const assetIds = [
    asencio.id,
    keepers.id,
    tshabalala.id,
    logo.id,
    verified.id,
  ];

  const timeline: Project = {
    id: projectId,
    name: "Maestros del futbol — day4",
    fps: 30,
    width: COMP_W,
    height: COMP_H,
    tracks: [
      track("video", "V1 · clips", videoClips),
      track("overlay", "V2 · branding", overlayClips),
      track("audio", "A1 · audio clips", audioClips),
    ],
    assetIds,
    markers,
    studio: {
      ...DEFAULT_STUDIO_EXTRAS,
      canvasElements,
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
      selectedElementId: null,
    },
    createdAt: now,
    updatedAt: now,
  };

  await prisma.project.create({
    data: {
      id: projectId,
      name: timeline.name,
      fps: timeline.fps,
      width: timeline.width,
      height: timeline.height,
      timelineJson: JSON.stringify(timeline),
    },
  });

  await prisma.projectAsset.createMany({
    data: assetIds.map((assetId) => ({ projectId, assetId })),
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        projectId,
        name: timeline.name,
        editUrl: `/edit/${projectId}`,
        durationSec: TOTAL,
        canvasTexts: canvasElements.length,
        assets: assetIds.length,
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
