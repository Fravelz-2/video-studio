import {
  compositionDuration,
  DEFAULT_TIMELINE_DURATION_SEC,
  type Project,
} from "@video-studio/core";
import type { StateCreator } from "zustand";

export type MediaPreviewSource = {
  id: string;
  label: string;
  mediaKind: "video" | "audio" | "image";
  src: string;
};

export type TransportSlice = {
  playhead: number;
  playing: boolean;
  playbackRate: number;
  mediaDuration: number;
  playerSource: "timeline" | "media";
  mediaPreview: MediaPreviewSource | null;
  setPlayhead: (t: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setPlaybackRate: (rate: number) => void;
  bumpPlaybackRate: (direction: 1 | -1) => void;
  seekRelative: (deltaSec: number) => void;
  seekToStart: () => void;
  seekToEnd: () => void;
  setMediaDuration: (sec: number) => void;
  setPlayerSource: (source: "timeline" | "media") => void;
  openMediaPreview: (source: MediaPreviewSource) => void;
  clearMediaPreview: () => void;
};

type TransportHost = TransportSlice & {
  project: Project | null;
};

export const createTransportSlice: StateCreator<
  TransportHost,
  [],
  [],
  TransportSlice
> = (set, get) => ({
  playhead: 0,
  playing: false,
  playbackRate: 1,
  mediaDuration: DEFAULT_TIMELINE_DURATION_SEC,
  playerSource: "timeline",
  mediaPreview: null,
  setPlayhead: (t) => set({ playhead: Math.max(0, t) }),
  setPlaying: (playing) => set({ playing }),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setPlaybackRate: (rate) =>
    set({ playbackRate: Math.min(2, Math.max(0.25, rate)) }),
  bumpPlaybackRate: (direction) => {
    const steps = [0.5, 1, 1.5, 2];
    const { playbackRate, playing } = get();
    if (direction === 1) {
      const next = steps.find((s) => s > playbackRate + 0.01) ?? 2;
      set({ playbackRate: next, playing: true });
      return;
    }
    const idx = [...steps].reverse().findIndex((s) => s < playbackRate - 0.01);
    if (idx === -1) {
      const { playhead } = get();
      set({ playhead: Math.max(0, playhead - 1), playing: false, playbackRate: 1 });
      return;
    }
    const next = [...steps].reverse()[idx] ?? 1;
    set({ playbackRate: next, playing: playing || next > 0 });
  },
  seekRelative: (deltaSec) => {
    const { playhead, project } = get();
    const dur = compositionDuration(project);
    set({
      playhead: Math.min(dur, Math.max(0, playhead + deltaSec)),
    });
  },
  seekToStart: () => set({ playhead: 0, playing: false }),
  seekToEnd: () => {
    const { project } = get();
    set({ playhead: Math.max(0, compositionDuration(project)), playing: false });
  },
  setMediaDuration: (sec) =>
    set({
      mediaDuration:
        Number.isFinite(sec) && sec > 0 ? sec : DEFAULT_TIMELINE_DURATION_SEC,
    }),
  setPlayerSource: (source) => {
    set({ playerSource: source, playing: false });
  },
  openMediaPreview: (source) =>
    set({
      mediaPreview: source,
      playerSource: "media",
      playing: false,
    }),
  clearMediaPreview: () =>
    set({
      mediaPreview: null,
      playerSource: "timeline",
      playing: false,
    }),
});
