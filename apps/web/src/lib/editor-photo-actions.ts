"use client";

import { composeStudioStill } from "@/lib/openvid/compose-still";
import { downloadBlob } from "@/lib/openvid/draw-frame";
import { writePhotoHandoff } from "@/lib/photo-handoff";
import { mediaApiUrl } from "@/lib/media-url";
import { getStudio, useProjectStore } from "@/stores/project-store";

export async function captureEditorStill(): Promise<Blob> {
  const { project, assets, playhead } = useProjectStore.getState();
  if (!project) throw new Error("No hay proyecto cargado");
  return composeStudioStill({
    project,
    studio: getStudio(project),
    assets: assets.map((a) => ({ id: a.id, kind: a.kind })),
    resolveMediaUrl: mediaApiUrl,
    timeSec: playhead,
    mimeType: "image/jpeg",
    qualityJpeg: 0.92,
  });
}

export async function openPlayheadInPhoto(
  routerPush: (href: string) => void,
): Promise<void> {
  const { project, playhead } = useProjectStore.getState();
  if (!project) throw new Error("No hay proyecto cargado");
  const blob = await captureEditorStill();
  await writePhotoHandoff(blob, {
    projectId: project.id,
    projectName: project.name,
    projectWidth: project.width,
    projectHeight: project.height,
    timeSec: playhead,
    source: "editor_frame",
  });
  routerPush("/photo");
}

export async function downloadPlayheadStill(): Promise<void> {
  const blob = await captureEditorStill();
  const t = useProjectStore.getState().playhead;
  downloadBlob(blob, `frame-${t.toFixed(2)}s.jpg`);
}
