"use client";

import { draggable } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { useLayoutEffect, type RefObject } from "react";
import { STUDIO_CLIP_DRAG } from "@/lib/drag-and-drop/types";
import { useLiveRef } from "@/lib/drag-and-drop/useLiveRef";

export function useClipDraggable(
  elementRef: RefObject<HTMLElement | null>,
  clip: { clipId: string; trackId: string },
  enabled = true,
) {
  const clipRef = useLiveRef(clip);

  useLayoutEffect(() => {
    const el = elementRef.current;
    if (!el || !enabled) return;
    return draggable({
      element: el,
      getInitialData: () => ({
        type: STUDIO_CLIP_DRAG,
        clipId: clipRef.current.clipId,
        trackId: clipRef.current.trackId,
      }),
    });
  }, [elementRef, enabled, clipRef]);
}
