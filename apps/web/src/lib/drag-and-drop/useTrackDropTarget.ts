"use client";

import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { useLayoutEffect, useState, type RefObject } from "react";
import {
  isStudioAssetDrag,
  isStudioClipDrag,
  STUDIO_TRACK_DROP,
} from "@/lib/drag-and-drop/types";
import { useLiveRef } from "@/lib/drag-and-drop/useLiveRef";

type DropHandlers = {
  onAssetDrop: (assetId: string, startSec: number) => void;
  onClipDrop: (clipId: string, startSec: number) => void;
  pxToTime: (clientX: number, rect: DOMRect) => number;
};

export function useTrackDropTarget(
  elementRef: RefObject<HTMLElement | null>,
  trackId: string,
  handlers: DropHandlers,
  enabled = true,
) {
  const [isOver, setIsOver] = useState(false);
  const trackRef = useLiveRef(trackId);
  const handlersRef = useLiveRef(handlers);

  useLayoutEffect(() => {
    const el = elementRef.current;
    if (!el || !enabled) return;
    return dropTargetForElements({
      element: el,
      getData: () => ({ type: STUDIO_TRACK_DROP, trackId: trackRef.current }),
      canDrop: ({ source }) =>
        isStudioAssetDrag(source) || isStudioClipDrag(source),
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: ({ source, location }) => {
        setIsOver(false);
        const rect = el.getBoundingClientRect();
        const input = location.current.input;
        const startSec = handlersRef.current.pxToTime(input.clientX, rect);
        if (isStudioAssetDrag(source)) {
          handlersRef.current.onAssetDrop(source.data.assetId, startSec);
        } else if (isStudioClipDrag(source)) {
          handlersRef.current.onClipDrop(source.data.clipId, startSec);
        }
      },
    });
  }, [elementRef, enabled, trackRef, handlersRef]);

  return isOver;
}
