import { createId } from "@video-studio/core";
import type { Project } from "@video-studio/core";
import { prisma } from "@video-studio/db";

export function defaultTimeline(id: string, name: string): Project {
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

export async function createProject(name = "Proyecto sin título") {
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

  return {
    ...timeline,
    id: project.id,
    name: project.name,
  };
}

export async function getOrCreateLatestProjectId(): Promise<string> {
  const latest = await prisma.project.findFirst({
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  });
  if (latest) return latest.id;
  const created = await createProject();
  return created.id;
}
