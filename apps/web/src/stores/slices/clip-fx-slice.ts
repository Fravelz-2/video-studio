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
  defaultPolygonInBBox,
  ensureMaskPointIds,
  horizontalBandPolygon,
  normalizeClipMask,
  remapPolygonToBBox,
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
  setSelectedClipMaskKind: (
    kind: ClipMask["kind"] | null,
    preset?: "default" | "band",
  ) => void;
  applyEngravedFramePreset: () => void;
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
        const merged = {
          ...base,
          ...nextMask,
          points: nextMask.points
            ? ensureMaskPointIds(nextMask.points)
            : base.points,
        };
        // BBox edits on polygons must remap vertices; otherwise normalize overwrites bbox.
        if (
          merged.kind === "polygon" &&
          !nextMask.points &&
          (nextMask.x != null ||
            nextMask.y != null ||
            nextMask.w != null ||
            nextMask.h != null)
        ) {
          return {
            ...clip,
            mask: (() => {
              const remapped = remapPolygonToBBox(merged, {
                x: merged.x,
                y: merged.y,
                w: merged.w,
                h: merged.h,
              });
              if (remapped.points) {
                return {
                  ...remapped,
                  points: ensureMaskPointIds(remapped.points),
                };
              }
              return remapped;
            })(),
          };
        }
        return {
          ...clip,
          mask: (() => {
            const normalized = normalizeClipMask(merged);
            if (normalized.kind === "polygon" && normalized.points) {
              return {
                ...normalized,
                points: ensureMaskPointIds(normalized.points),
              };
            }
            return normalized;
          })(),
        };
      });
    }
    if (host.gestureBaseline) host.applyEphemeral(updated);
    else host.commit(updated);
  },
  setSelectedClipMaskKind: (kind, preset = "default") => {
    const host = get();
    const ids = selectedIds(host);
    if (!host.project || !ids.length) return;
    let updated = host.project;
    for (const clipId of ids) {
      updated = mapClip(updated, clipId, (clip) => {
        if (!kind) {
          const { mask: _drop, ...rest } = clip;
          void _drop;
          return rest as Clip;
        }
        const base = clip.mask ?? { ...DEFAULT_CLIP_MASK };
        if (kind === "polygon") {
          const points =
            preset === "band"
              ? horizontalBandPolygon()
              : defaultPolygonInBBox(base.x, base.y, base.w, base.h, 4);
          return {
            ...clip,
            mask: normalizeClipMask({
              ...base,
              kind: "polygon",
              points,
            }),
          };
        }
        if (kind === "roundRect") {
          return {
            ...clip,
            mask: normalizeClipMask({
              ...base,
              kind: "roundRect",
              cornerRadius: base.cornerRadius ?? 0.15,
              points: undefined,
            }),
          };
        }
        return {
          ...clip,
          mask: normalizeClipMask({
            ...base,
            kind,
            cornerRadius: undefined,
            points: undefined,
          }),
        };
      });
    }
    host.commit(updated);
  },
  applyEngravedFramePreset: () => {
    const host = get();
    const ids = selectedIds(host);
    if (!host.project || !ids.length) return;
    let updated = host.project;
    for (const clipId of ids) {
      updated = mapClip(updated, clipId, (clip) => {
        let effects = addCatalogEffect(clip.effects, "filter-duotone");
        effects = addCatalogEffect(effects, "filter-hatch");
        return {
          ...clip,
          mask: normalizeClipMask({
            kind: "polygon",
            x: 0,
            y: 0,
            w: 1,
            h: 1,
            feather: 0.02,
            invert: false,
            points: horizontalBandPolygon(0.34, 0.26, 0.06),
          }),
          effects,
        };
      });
    }
    host.commit(updated);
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
