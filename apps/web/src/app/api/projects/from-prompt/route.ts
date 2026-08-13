import { createId, emptyProbe, type Project } from "@video-studio/core";
import {
  assertOwnerCanAddProject,
  prisma,
  relativeToStorage,
  uploadsDir,
} from "@video-studio/db";
import { jsonError, planLimitResponse, publicErrorMessage } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

const bodySchema = z.object({
  prompt: z.string().min(3).max(4000),
  name: z.string().max(120).optional(),
});

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (d: Buffer) => {
      err += d.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(err.slice(-500) || `ffmpeg exit ${code}`));
    });
  });
}

/**
 * Create a project + silent placeholder asset for prompt-to-video jobs (no upload).
 */
export async function POST(req: Request) {
  if (process.env.ENABLE_PROMPT_TO_VIDEO !== "1") {
    return jsonError("preset not found", 404);
  }
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "prompt-projects", auth.principal.userId);
  if (limited) return limited;
  const quota = await assertOwnerCanAddProject(
    auth.principal.userId,
    auth.principal.plan,
  );
  if (!quota.ok) return planLimitResponse(quota);

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }
  const body = parsed.data;
  const projectId = createId();
  const assetId = createId();
  const dir = uploadsDir(assetId);
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, "placeholder.mp4");

  try {
    await runFfmpeg([
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=1080x1920:d=1",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=44100:cl=stereo",
      "-c:v",
      "libx264",
      "-t",
      "1",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      filePath,
    ]);
  } catch (err) {
    return jsonError(
      publicErrorMessage(err, "failed to create placeholder video"),
      500,
    );
  }

  const name = body.name?.trim() || body.prompt.slice(0, 60);
  const now = new Date().toISOString();
  const timeline: Project = {
    id: projectId,
    name,
    fps: 30,
    width: 1080,
    height: 1920,
    tracks: [],
    assetIds: [assetId],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };

  await prisma.asset.create({
    data: {
      id: assetId,
      ownerId: auth.principal.userId,
      kind: "video",
      originalName: "prompt-placeholder.mp4",
      storagePath: relativeToStorage(filePath),
      mimeType: "video/mp4",
      bytes: BigInt(0),
      probeJson: JSON.stringify(emptyProbe()),
    },
  });

  await prisma.project.create({
    data: {
      id: projectId,
      ownerId: auth.principal.userId,
      name,
      fps: 30,
      width: 1080,
      height: 1920,
      timelineJson: JSON.stringify(timeline),
      assets: { create: [{ assetId }] },
    },
  });

  return NextResponse.json({
    project: { id: projectId, name },
    asset: { id: assetId },
    prompt: body.prompt,
  });
}
