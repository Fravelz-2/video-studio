"use client";

import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { useLayoutEffect, useState, type RefObject } from "react";
import type { AssetKind, TrackType } from "@video-studio/core";
import { assetFitsTrack, clipFitsTrack } from "@video-studio/core";
import {
  isStudioAssetDrag,
  isStudioCatalogElementDrag,
  isStudioClipDrag,
  STUDIO_TRACK_DROP,
  type StudioCatalogElementDragData,
} from "@/lib/drag-and-drop/types";
import { useLiveRef } from "@/lib/drag-and-drop/useLiveRef";

type DropHandlers = {
  onAssetDrop: (assetId: string, startSec: number) => void;
  onClipDrop: (clipId: string, startSec: number) => void;
  onCatalogElementDrop?: (
    data: StudioCatalogElementDragData,
    startSec: number,
  ) => void;
  onDragOver?: (args: {
    startSec: number;
    source: "asset" | "clip" | "catalog";
    assetId?: string;
    clipId?: string;
  }) => void;
  onDragLeaveTarget?: () => void;
  /** Map pointer X → timeline seconds (clip/asset start before grab offset). */
  pxToTime: (clientX: number, rect: DOMRect) => number;
  /** Pixels per second (timeline zoom) for grab-offset conversion. */
  pixelsPerSecond: number;
  getAssetKind?: (assetId: string) => AssetKind | null;
  getClipTrackType?: (clipId: string) => TrackType | null;
};

export function useTrackDropTarget(
  elementRef: RefObject<HTMLElement | null>,
  track: { id: string; type: TrackType; locked: boolean },
  handlers: DropHandlers,
  enabled = true,
) {
  const [isOver, setIsOver] = useState(false);
  const [isValid, setIsValid] = useState(true);
  const trackRef = useLiveRef(track);
  const handlersRef = useLiveRef(handlers);

  useLayoutEffect(() => {
    const el = elementRef.current;
    if (!el || !enabled || track.locked) return;

    function resolveStartSec(
      source: { data: Record<string, unknown> },
      clientX: number,
    ): number {
      const rect = el!.getBoundingClientRect();
      const cursorTime = handlersRef.current.pxToTime(clientX, rect);
      if (isStudioClipDrag(source)) {
        const offsetPx =
          typeof source.data.grabOffsetPx === "number"
            ? source.data.grabOffsetPx
            : 0;
        const zoom = handlersRef.current.pixelsPerSecond || 1;
        return Math.max(0, cursorTime - offsetPx / zoom);
      }
      return Math.max(0, cursorTime);
    }

    return dropTargetForElements({
      element: el,
      getData: () => ({
        type: STUDIO_TRACK_DROP,
        trackId: trackRef.current.id,
      }),
      canDrop: ({ source }) => {
        const t = trackRef.current;
        if (t.locked) return false;
        if (isStudioCatalogElementDrag(source)) return true;
        if (isStudioAssetDrag(source)) {
          const kind =
            handlersRef.current.getAssetKind?.(source.data.assetId) ?? null;
          if (!kind) return true;
          return assetFitsTrack(kind, t.type);
        }
        if (isStudioClipDrag(source)) {
          const srcType =
            handlersRef.current.getClipTrackType?.(source.data.clipId) ?? null;
          if (!srcType) return true;
          return clipFitsTrack(srcType, t.type);
        }
        return false;
      },
      onDragEnter: ({ source }) => {
        setIsOver(true);
        const t = trackRef.current;
        let valid = true;
        if (isStudioCatalogElementDrag(source)) {
          valid = true;
        } else if (isStudioAssetDrag(source)) {
          const kind =
            handlersRef.current.getAssetKind?.(source.data.assetId) ?? null;
          valid = !kind || assetFitsTrack(kind, t.type);
        } else if (isStudioClipDrag(source)) {
          const srcType =
            handlersRef.current.getClipTrackType?.(source.data.clipId) ?? null;
          valid = !srcType || clipFitsTrack(srcType, t.type);
        }
        setIsValid(valid);
      },
      onDrag: ({ source, location }) => {
        const startSec = resolveStartSec(source, location.current.input.clientX);
        if (isStudioCatalogElementDrag(source)) {
          handlersRef.current.onDragOver?.({
            startSec,
            source: "catalog",
          });
        } else if (isStudioAssetDrag(source)) {
          handlersRef.current.onDragOver?.({
            startSec,
            source: "asset",
            assetId: source.data.assetId,
          });
        } else if (isStudioClipDrag(source)) {
          handlersRef.current.onDragOver?.({
            startSec,
            source: "clip",
            clipId: source.data.clipId,
          });
        }
      },
      onDragLeave: () => {
        setIsOver(false);
        setIsValid(true);
        handlersRef.current.onDragLeaveTarget?.();
      },
      onDrop: ({ source, location }) => {
        setIsOver(false);
        setIsValid(true);
        const startSec = resolveStartSec(source, location.current.input.clientX);
        if (isStudioCatalogElementDrag(source)) {
          handlersRef.current.onCatalogElementDrop?.(source.data, startSec);
        } else if (isStudioAssetDrag(source)) {
          handlersRef.current.onAssetDrop(source.data.assetId, startSec);
        } else if (isStudioClipDrag(source)) {
          handlersRef.current.onClipDrop(source.data.clipId, startSec);
        }
      },
    });
  }, [elementRef, enabled, track.locked, track.id, track.type, trackRef, handlersRef]);

  return { isOver, isValid };
}
