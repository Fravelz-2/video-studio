/**
 * Seed «Maestros del fútbol — day4» as an editable Video Studio project.
 * Usage: pnpm exec tsx scripts/seed-maestros-day4.ts
 */
import {
  createId,
  DEFAULT_STUDIO_EXTRAS,
  DEFAULT_TRANSFORM,
  type AssetProbe,
  type Clip,
  type Marker,
  type Project,
  type Track,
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

/** Kdenlive playlist timing (seconds). */
const SEG = {
  asencio: { start: 0, duration: 11.467 },
  gap1: 1.333,
  keepers: { start: 12.8, duration: 16.533 },
  gap2: 1.733,
  tshabalala: { start: 31.066, duration: 22.267 },
} as const;

const TOTAL = SEG.tshabalala.start + SEG.tshabalala.duration;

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

  const videoClips: Clip[] = [
    clip({
      assetId: asencio.id,
      start: SEG.asencio.start,
      duration: SEG.asencio.duration,
      sourceDuration: dAsencio,
      label: "Asencio tackle",
    }),
    clip({
      assetId: keepers.id,
      start: SEG.keepers.start,
      duration: SEG.keepers.duration,
      sourceDuration: dKeepers,
      label: "Mpasi / porteros",
    }),
    clip({
      assetId: tshabalala.id,
      start: SEG.tshabalala.start,
      duration: SEG.tshabalala.duration,
      sourceDuration: dTsha,
      label: "Tshabalala 2010",
    }),
  ];

  // Linked audio from the same video assets (editable independently).
  const audioClips: Clip[] = videoClips.map((c) => ({
    ...c,
    id: createId(),
  }));

  const overlayClips: Clip[] = [
    clip({
      assetId: logo.id,
      start: 0,
      duration: TOTAL,
      sourceDuration: TOTAL,
      label: "Logo",
      transform: {
        ...DEFAULT_TRANSFORM,
        x: 0.32,
        y: -0.38,
        scaleX: 0.22,
        scaleY: 0.22,
      },
    }),
    clip({
      assetId: verified.id,
      start: 0,
      duration: TOTAL,
      sourceDuration: TOTAL,
      label: "Verificado",
      transform: {
        ...DEFAULT_TRANSFORM,
        x: 0.12,
        y: -0.42,
        scaleX: 0.08,
        scaleY: 0.08,
      },
    }),
  ];

  const markers: Marker[] = [
    {
      id: createId(),
      time: SEG.asencio.start,
      label: "La entrada de Asencio :o",
      color: "#f8f8f8",
      kind: "manual",
    },
    {
      id: createId(),
      time: 4.5,
      label: '"Tengo que detenerlo"',
      color: "#680003",
      kind: "manual",
    },
    {
      id: createId(),
      time: SEG.keepers.start,
      label:
        '"La extraordinaria Copa del Mundo de Mpasi: ¡Qué clase magistral otra vez esta noche contra Inglaterra!"',
      color: "#f8f8f8",
      kind: "manual",
    },
    {
      id: createId(),
      time: SEG.tshabalala.start,
      label: "La cabra que abrió el Mundial de Sudáfrica 2010",
      color: "#f8f8f8",
      kind: "manual",
    },
    {
      id: createId(),
      time: SEG.tshabalala.start + 0.5,
      label: "Sigenos para ver mejores momentos del futbol.",
      color: "#f8f8f8",
      kind: "manual",
    },
    {
      id: createId(),
      time: 0,
      label: "Maestros del futbol · @maestros_del_futbol",
      color: "#959595",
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
    width: 1080,
    height: 1920,
    tracks: [
      track("video", "V1 · clips", videoClips),
      track("overlay", "V2 · branding", overlayClips),
      track("audio", "A1 · audio clips", audioClips),
    ],
    assetIds,
    markers,
    studio: {
      ...DEFAULT_STUDIO_EXTRAS,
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
