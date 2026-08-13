import type {
  Clip,
  ClipFilterId,
  ClipMask,
  ClipTransition,
  Project,
} from "@video-studio/core";
import {
  addCatalogEffect,
  DEFAULT_CLIP_MASK,
  removeEffectFromStack,
  reorderEffectStack,
  setClipEffect,
  toggleEffectEnabled,
  updateEffectParams,
} from "@video-studio/core";
import type { StateCreator } from "zustand";
import { mapClip } from "../project-clip-map";

export type ClipFxSlice = {
  updateSelectedClipFilter: (id: ClipFilterId) => void;
  updateSelectedClipTransitionOut: (next: ClipTransition | null) => void;
  updateSelectedClipMask: (next: Partial<ClipMask> | null) => void;
  addEffectFromCatalog: (catalogId: string) => void;
  toggleSelectedEffect: (stackId: string) => void;
  removeSelectedEffect: (stackId: string) => void;
  reorderSelectedEffects: (fromIndex: number, toIndex: number) => void;
  updateSelectedEffectParams: (
    stackId: string,
    params: Record<string, number>,
  ) => void;
};

type ClipFxHost = ClipFxSlice & {
  project: Project | null;
  selectedClipId: string | null;
  selectedClipIds: string[];
  gestureBaseline: Project | null;
  commit: (next: Project) => void;
  applyEphemeral: (next: Project) => void;
};

function selectedIds(host: ClipFxHost): string[] {
  if (host.selectedClipIds.length > 0) return host.selectedClipIds;
  return host.selectedClipId ? [host.selectedClipId] : [];
}

export const createClipFxSlice: StateCreator<
  ClipFxHost,
  [],
  [],
  ClipFxSlice
> = (_set, get) => ({
  updateSelectedClipFilter: (id) => {
    const host = get();
    const ids = selectedIds(host);
    if (!host.project || !ids.length) return;
    let next = host.project;
    for (const clipId of ids) {
      next = mapClip(next, clipId, (clip) => ({
        ...clip,
        effects:
          id === "none"
            ? setClipEffect(clip.effects, "filter", null)
            : setClipEffect(clip.effects, "filter", { type: "filter", id }),
      }));
    }
    if (host.gestureBaseline) host.applyEphemeral(next);
    else host.commit(next);
  },
  updateSelectedClipTransitionOut: (transition) => {
    const host = get();
    const ids = selectedIds(host);
    if (!host.project || !ids.length) return;
    let next = host.project;
    for (const clipId of ids) {
      next = mapClip(next, clipId, (clip) => {
        if (!transition) {
          const { transitionOut: _, ...rest } = clip;
          void _;
          return rest as Clip;
        }
        const durationSec = Math.min(
          Math.max(0.05, transition.durationSec),
          Math.max(0.05, clip.duration / 2),
        );
        return {
          ...clip,
          transitionOut: {
            type: transition.type,
            durationSec,
            direction: transition.direction,
          },
        };
      });
    }
    if (host.gestureBaseline) host.applyEphemeral(next);
    else host.commit(next);
  },
  updateSelectedClipMask: (nextMask) => {
    const host = get();
    const ids = selectedIds(host);
    if (!host.project || !ids.length) return;
    let updated = host.project;
    for (const clipId of ids) {
      updated = mapClip(updated, clipId, (clip) => {
        if (!nextMask) {
          const { mask: _drop, ...rest } = clip;
          void _drop;
          return rest as Clip;
        }
        const base = clip.mask ?? { ...DEFAULT_CLIP_MASK };
        return {
          ...clip,
          mask: {
            ...base,
            ...nextMask,
            x: Math.min(1, Math.max(0, nextMask.x ?? base.x)),
            y: Math.min(1, Math.max(0, nextMask.y ?? base.y)),
            w: Math.min(1, Math.max(0.02, nextMask.w ?? base.w)),
            h: Math.min(1, Math.max(0.02, nextMask.h ?? base.h)),
            feather: Math.min(1, Math.max(0, nextMask.feather ?? base.feather)),
          },
        };
      });
    }
    if (host.gestureBaseline) host.applyEphemeral(updated);
    else host.commit(updated);
  },
  addEffectFromCatalog: (catalogId) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        effects: addCatalogEffect(clip.effects, catalogId),
      })),
    );
  },
  toggleSelectedEffect: (stackId) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        effects: toggleEffectEnabled(clip.effects, stackId),
      })),
    );
  },
  removeSelectedEffect: (stackId) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        effects: removeEffectFromStack(clip.effects, stackId),
      })),
    );
  },
  updateSelectedEffectParams: (stackId, params) => {
    const { project, selectedClipId, commit, applyEphemeral, gestureBaseline } =
      get();
    if (!project || !selectedClipId) return;
    const next = mapClip(project, selectedClipId, (clip) => ({
      ...clip,
      effects: updateEffectParams(clip.effects, stackId, params),
    }));
    if (gestureBaseline) applyEphemeral(next);
    else commit(next);
  },
  reorderSelectedEffects: (fromIndex, toIndex) => {
    const { project, selectedClipId, commit } = get();
    if (!project || !selectedClipId) return;
    commit(
      mapClip(project, selectedClipId, (clip) => ({
        ...clip,
        effects: reorderEffectStack(clip.effects, fromIndex, toIndex),
      })),
    );
  },
});
