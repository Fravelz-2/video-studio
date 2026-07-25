"use client";

import { draggable } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { preserveOffsetOnSource } from "@atlaskit/pragmatic-drag-and-drop/element/preserve-offset-on-source";
import { useLayoutEffect, type RefObject } from "react";
import { STUDIO_CLIP_DRAG, STUDIO_TRACK_DROP } from "@/lib/drag-and-drop/types";
import { useLiveRef } from "@/lib/drag-and-drop/useLiveRef";

export function useClipDraggable(
  elementRef: RefObject<HTMLElement | null>,
  clip: { clipId: string; trackId: string; widthPx: number; label?: string },
  enabled = true,
  onDragStart?: () => void,
  onDragEnd?: (args: { droppedOnTrack: boolean }) => void,
) {
  const clipRef = useLiveRef(clip);
  const startRef = useLiveRef(onDragStart);
  const endRef = useLiveRef(onDragEnd);

  useLayoutEffect(() => {
    const el = elementRef.current;
    if (!el || !enabled) return;
    return draggable({
      element: el,
      getInitialData: ({ input, element }) => {
        const rect = element.getBoundingClientRect();
        return {
          type: STUDIO_CLIP_DRAG,
          clipId: clipRef.current.clipId,
          trackId: clipRef.current.trackId,
          grabOffsetPx: Math.max(0, input.clientX - rect.left),
        };
      },
      onGenerateDragPreview: ({ nativeSetDragImage, source, location }) => {
        setCustomNativeDragPreview({
          nativeSetDragImage,
          getOffset: preserveOffsetOnSource({
            element: source.element,
            input: location.current.input,
          }),
          render: ({ container }) => {
            const ghost = document.createElement("div");
            ghost.style.width = `${Math.max(24, clipRef.current.widthPx)}px`;
            ghost.style.height = "28px";
            ghost.style.borderRadius = "4px";
            ghost.style.background = "rgba(168, 85, 247, 0.55)";
            ghost.style.border = "1px solid rgba(255,255,255,0.35)";
            ghost.style.fontSize = "10px";
            ghost.style.color = "white";
            ghost.style.padding = "4px 6px";
            ghost.style.overflow = "hidden";
            ghost.style.whiteSpace = "nowrap";
            ghost.style.opacity = "0.85";
            ghost.style.pointerEvents = "none";
            ghost.textContent =
              clipRef.current.label?.slice(0, 28) ??
              clipRef.current.clipId.slice(0, 8);
            container.append(ghost);
          },
        });
      },
      onDragStart: () => {
        el.style.opacity = "0.35";
        startRef.current?.();
      },
      onDrop: ({ location }) => {
        el.style.opacity = "";
        const droppedOnTrack = location.current.dropTargets.some(
          (t) => (t.data as { type?: string }).type === STUDIO_TRACK_DROP,
        );
        endRef.current?.({ droppedOnTrack });
      },
    });
  }, [elementRef, enabled, clipRef, startRef, endRef]);
}
