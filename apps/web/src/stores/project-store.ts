"use client";

import type { Clip, Project, Track } from "@video-studio/core";
import { createId, rippleDelete, splitClip } from "@video-studio/core";
import { create } from "zustand";

type EditorState = {
  project: Project | null;
  selectedClipId: string | null;
  playhead: number;
  past: Project[];
  future: Project[];
  setProject: (p: Project) => void;
  load: (p: Project) => void;
  selectClip: (id: string | null) => void;
  setPlayhead: (t: number) => void;
  commit: (next: Project) => void;
  undo: () => void;
  redo: () => void;
  splitAtPlayhead: () => void;
  deleteSelectedRipple: () => void;
};

function findClip(
  project: Project,
  clipId: string,
): { track: Track; clip: Clip } | null {
  for (const track of project.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

export const useProjectStore = create<EditorState>((set, get) => ({
  project: null,
  selectedClipId: null,
  playhead: 0,
  past: [],
  future: [],
  setProject: (p) => set({ project: p }),
  load: (p) => set({ project: p, past: [], future: [], selectedClipId: null, playhead: 0 }),
  selectClip: (id) => set({ selectedClipId: id }),
  setPlayhead: (t) => set({ playhead: t }),
  commit: (next) => {
    const { project, past } = get();
    if (!project) {
      set({ project: next });
      return;
    }
    set({
      project: next,
      past: [...past, project].slice(-100),
      future: [],
    });
  },
  undo: () => {
    const { past, project, future } = get();
    if (!past.length || !project) return;
    const prev = past[past.length - 1];
    set({
      project: prev,
      past: past.slice(0, -1),
      future: [project, ...future],
    });
  },
  redo: () => {
    const { future, project, past } = get();
    if (!future.length || !project) return;
    const next = future[0];
    set({
      project: next,
      future: future.slice(1),
      past: [...past, project],
    });
  },
  splitAtPlayhead: () => {
    const { project, selectedClipId, playhead, commit } = get();
    if (!project || !selectedClipId) return;
    const found = findClip(project, selectedClipId);
    if (!found) return;
    commit(splitClip(project, found.track.id, selectedClipId, playhead));
  },
  deleteSelectedRipple: () => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    const found = findClip(project, selectedClipId);
    if (!found) return;
    commit(rippleDelete(project, found.track.id, selectedClipId));
  },
}));

export function emptyEditorProject(id: string): Project {
  const now = new Date().toISOString();
  return {
    id,
    name: "Untitled",
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [
      {
        id: createId(),
        type: "video",
        name: "V1",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
      {
        id: createId(),
        type: "audio",
        name: "A1",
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
