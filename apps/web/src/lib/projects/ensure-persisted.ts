"use client";

import { apiFetch } from "@/lib/api-fetch";
import { useProjectStore } from "@/stores/project-store";

function buildPayload() {
  const p = useProjectStore.getState().project;
  if (!p) return null;
  return JSON.stringify({
    name: p.name,
    width: p.width,
    height: p.height,
    fps: p.fps,
    timeline: p,
  });
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
  };
  return body.error || body.message || fallback;
}

/**
 * Ensures the in-memory project exists in the DB.
 * Drafts (home `/`) get created on first save/upload, then the caller
 * can navigate to `/edit/[id]`.
 * @throws Error with API message when create is rejected (e.g. plan limit)
 */
export async function ensureProjectPersisted(): Promise<string | null> {
  const store = useProjectStore.getState();
  const project = store.project;
  if (!project) return null;

  const existing = await apiFetch(`/api/projects/${project.id}`);
  if (existing.ok) return project.id;

  const createRes = await apiFetch("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: project.name || "Proyecto sin título" }),
  });
  if (!createRes.ok) {
    throw new Error(
      await readApiError(
        createRes,
        `No se pudo crear el proyecto (${createRes.status})`,
      ),
    );
  }

  const data = (await createRes.json()) as { project: { id: string } };
  const newId = data.project.id;
  const next = { ...project, id: newId };
  store.load(next, store.assets);

  const payload = buildPayload();
  if (payload) {
    await apiFetch(`/api/projects/${newId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
  }

  return newId;
}
