import { createId } from "@video-studio/core";
import type { Project } from "@video-studio/core";
import { prisma } from "@video-studio/db";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

function defaultTimeline(id: string, name: string): Project {
  const now = new Date().toISOString();
  return {
    id,
    name,
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [
      {
        id: createId(),
        type: "video",
        name: "Pista de video 1",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "video",
        name: "Pista de video 2",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "overlay",
        name: "Pista de video 3",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "audio",
        name: "Pista de audio 1",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "audio",
        name: "Pista de audio 2",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
    ],
    assetIds: [],
    markers: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function GET() {
  const projects = await prisma.project.findMany({
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return NextResponse.json({
    projects: projects.map((p: { id: string; name: string; updatedAt: Date; width: number; height: number }) => ({
      id: p.id,
      name: p.name,
      updatedAt: p.updatedAt,
      width: p.width,
      height: p.height,
    })),
  });
}

export async function POST(req: Request) {
  let name = "Proyecto sin título";
  try {
    const body = (await req.json()) as { name?: string };
    if (body.name?.trim()) name = body.name.trim();
  } catch {
    /* empty body ok */
  }

  const id = createId();
  const timeline = defaultTimeline(id, name);
  const project = await prisma.project.create({
    data: {
      id,
      name,
      fps: timeline.fps,
      width: timeline.width,
      height: timeline.height,
      timelineJson: JSON.stringify(timeline),
    },
  });

  return NextResponse.json({
    project: {
      ...timeline,
      id: project.id,
      name: project.name,
    },
  });
}
