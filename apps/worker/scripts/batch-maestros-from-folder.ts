/**
 * Batch-create Maestros projects from a folder of MP4s (3–4 clips each).
 *
 * Usage:
 *   cd apps/worker && pnpm exec tsx scripts/batch-maestros-from-folder.ts \
 *     --dir=/home/fravelz/Videos/otros/instagram/futbol \
 *     --per=4 \
 *     --template=tpl_user_maestros_day4
 *
 *   … --dry-run   # list chunks only, no DB writes
 */
import {
  createId,
  DEFAULT_STUDIO_EXTRAS,
  DEFAULT_TRANSFORM,
  type AssetProbe,
  type CanvasElement,
  type Clip,
  type Project,
  type Track,
} from "@video-studio/core";
import {
  prisma,
  relativeToStorage,
  resolveUnderStorage,
  uploadsDir,
} from "@video-studio/db";
import { probeFile } from "@video-studio/media";
import { copyFile, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const COMP_W = 1080;
const COMP_H = 1920;

const DEFAULT_DIR = "/home/fravelz/Videos/otros/instagram/futbol";
const DEFAULT_PER = 4;
const DEFAULT_TEMPLATE = "tpl_user_maestros_day4";

const BRANDING = {
  logo: "0cceb60c369245ed9c4f093c",
  verified: "e59bc5ba573b4e469ccdd211",
} as const;

type CliOpts = {
  dir: string;
  per: number;
  template: string;
  dryRun: boolean;
};

type IngestedClip = {
  file: string;
  absPath: string;
  assetId: string;
  title: string;
  durationSec: number;
};

type ManifestClip = {
  file: string;
  assetId: string;
  title: string;
  durationSec: number;
};

type ManifestProject = {
  id: string;
  name: string;
  editUrl: string;
  clips: ManifestClip[];
};

type Manifest = {
  templateId: string;
  templateName: string;
  sourceDir: string;
  perProject: number;
  dryRun: boolean;
  projects: ManifestProject[];
  manifestPath?: string;
};

function parseArgs(argv: string[]): CliOpts {
  let dir = DEFAULT_DIR;
  let per = DEFAULT_PER;
  let template = DEFAULT_TEMPLATE;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }
    if (arg.startsWith("--dir=")) {
      dir = arg.slice("--dir=".length);
      continue;
    }
    if (arg.startsWith("--per=")) {
      const n = Number(arg.slice("--per=".length));
      if (!Number.isFinite(n) || n < 1 || n > 8) {
        throw new Error(`Invalid --per=${arg} (use 1–8)`);
      }
      per = Math.floor(n);
      continue;
    }
    if (arg.startsWith("--template=")) {
      template = arg.slice("--template=".length);
      continue;
    }
    if (arg.startsWith("-")) {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }

  return { dir, per, template, dryRun };
}

function humanizeFilename(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  const spaced = base.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!spaced) return filename;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function pctX(px: number) {
  return (px / COMP_W) * 100;
}
function pctY(px: number) {
  return (px / COMP_H) * 100;
}

function textEl(opts: {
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

function mediaClip(opts: {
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
    transform: { ...DEFAULT_TRANSFORM },
    effects: [],
    label: opts.label,
  };
}

function track(type: Track["type"], name: string, clips: Clip[]): Track {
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

async function listMp4s(dir: string): Promise<string[]> {
  const entries = await readdir(dir);
  return entries
    .filter((f) => f.toLowerCase().endsWith(".mp4"))
    .sort((a, b) => a.localeCompare(b))
    .map((f) => path.join(dir, f));
}

async function ingestFile(opts: {
  absPath: string;
  originalName: string;
}): Promise<{ id: string; probe: AssetProbe; bytes: number }> {
  const id = createId();
  const ext = path.extname(opts.absPath).toLowerCase() || ".mp4";
  const dir = uploadsDir(id);
  await mkdir(dir, { recursive: true });
  const dest = path.join(dir, `source${ext}`);
  await copyFile(opts.absPath, dest);
  const bytes = (await stat(dest)).size;
  const probe = await probeFile(dest);

  await prisma.asset.create({
    data: {
      id,
      kind: "video",
      originalName: opts.originalName,
      storagePath: relativeToStorage(dest),
      mimeType: "video/mp4",
      bytes,
      probeJson: JSON.stringify(probe),
    },
  });

  return { id, probe, bytes };
}

function buildProjectTimeline(opts: {
  projectId: string;
  name: string;
  clips: IngestedClip[];
}): Project {
  const now = new Date().toISOString();
  let t = 0;
  const videoClips: Clip[] = [];
  const audioClips: Clip[] = [];
  const titleEls: CanvasElement[] = [];

  for (const c of opts.clips) {
    const duration = Math.max(0.1, c.durationSec);
    videoClips.push(
      mediaClip({
        assetId: c.assetId,
        start: t,
        duration,
        label: c.title,
      }),
    );
    audioClips.push(
      mediaClip({
        assetId: c.assetId,
        start: t,
        duration,
        label: c.title,
      }),
    );
    titleEls.push(
      textEl({
        content: c.title,
        xPx: 270,
        yPx: 409,
        boxWPx: 496,
        boxHPx: 55,
        fontSize: 36,
        color: "#fff8f8",
        weight: "bold",
        start: t,
        duration,
        zIndex: 20,
      }),
    );
    t += duration;
  }

  const total = t;

  return {
    id: opts.projectId,
    name: opts.name,
    fps: 30,
    width: COMP_W,
    height: COMP_H,
    tracks: [
      track("video", "V1 · clips", videoClips),
      track("audio", "A1 · audio", audioClips),
    ],
    assetIds: [
      ...opts.clips.map((c) => c.assetId),
      BRANDING.logo,
      BRANDING.verified,
    ],
    markers: [],
    studio: {
      ...DEFAULT_STUDIO_EXTRAS,
      canvasElements: [
        imageEl({
          assetId: BRANDING.logo,
          xPx: 65,
          yPx: 100,
          wPx: 250,
          hPx: 250,
          start: 0,
          duration: total,
          zIndex: 5,
        }),
        imageEl({
          assetId: BRANDING.verified,
          xPx: 883,
          yPx: 146,
          wPx: 85,
          hPx: 85,
          start: 0,
          duration: total,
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
          duration: total,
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
          duration: total,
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
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const absDir = path.resolve(opts.dir);

  const template = await prisma.template.findUnique({
    where: { id: opts.template },
  });
  if (!template) {
    throw new Error(
      `Template ${opts.template} not found — run create-maestros-user-template.ts`,
    );
  }

  const brandAssets = await prisma.asset.findMany({
    where: { id: { in: Object.values(BRANDING) } },
    select: { id: true },
  });
  if (brandAssets.length !== Object.values(BRANDING).length) {
    throw new Error("Missing branding assets — run seed-maestros-day4.ts first");
  }

  const files = await listMp4s(absDir);
  if (!files.length) {
    throw new Error(`No .mp4 files in ${absDir}`);
  }

  const groups = chunkArray(files, opts.per);

  if (opts.dryRun) {
    const manifest: Manifest = {
      templateId: template.id,
      templateName: template.name,
      sourceDir: absDir,
      perProject: opts.per,
      dryRun: true,
      projects: groups.map((group, i) => ({
        id: `(dry-run-${i + 1})`,
        name: `Maestros lote ${i + 1}`,
        editUrl: `/edit/(dry-run-${i + 1})`,
        clips: group.map((abs) => ({
          file: path.basename(abs),
          assetId: "(pending)",
          title: humanizeFilename(abs),
          durationSec: 0,
        })),
      })),
    };
    console.log(JSON.stringify(manifest, null, 2));
    return;
  }

  const manifestProjects: ManifestProject[] = [];

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    const ingested: IngestedClip[] = [];

    for (const absPath of group) {
      const file = path.basename(absPath);
      const { id, probe } = await ingestFile({
        absPath,
        originalName: file,
      });
      const durationSec = probe.durationSec ?? 10;
      ingested.push({
        file,
        absPath,
        assetId: id,
        title: humanizeFilename(file),
        durationSec,
      });
    }

    const projectId = createId();
    const name = `Maestros lote ${i + 1}`;
    const timeline = buildProjectTimeline({
      projectId,
      name,
      clips: ingested,
    });

    await prisma.project.create({
      data: {
        id: projectId,
        name,
        fps: timeline.fps,
        width: timeline.width,
        height: timeline.height,
        timelineJson: JSON.stringify(timeline),
        sourceTemplateId: template.id,
        variableValuesJson: JSON.stringify({
          texto: ingested[0]?.title ?? "",
          video: ingested[0]?.assetId ?? "",
        }),
        assets: {
          create: timeline.assetIds.map((assetId) => ({ assetId })),
        },
      },
    });

    manifestProjects.push({
      id: projectId,
      name,
      editUrl: `/edit/${projectId}`,
      clips: ingested.map((c) => ({
        file: c.file,
        assetId: c.assetId,
        title: c.title,
        durationSec: c.durationSec,
      })),
    });
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const manifestName = `maestros-batch-${stamp}.json`;
  await mkdir(resolveUnderStorage("tmp"), { recursive: true });
  const manifestPath = resolveUnderStorage("tmp", manifestName);

  const manifest: Manifest = {
    templateId: template.id,
    templateName: template.name,
    sourceDir: absDir,
    perProject: opts.per,
    dryRun: false,
    projects: manifestProjects,
    manifestPath,
  };

  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  console.log(JSON.stringify(manifest, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
