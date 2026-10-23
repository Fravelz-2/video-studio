"use client";

import { draggable } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { pointerOutsideOfPreview } from "@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview";
import { useLayoutEffect, type RefObject } from "react";
import { STUDIO_ASSET_DRAG } from "@/lib/drag-and-drop/types";
import { useLiveRef } from "@/lib/drag-and-drop/useLiveRef";

export function useAssetDraggable(
  elementRef: RefObject<HTMLElement | null>,
  asset: { id: string; label?: string; widthPx?: number },
  enabled = true,
) {
  const assetRef = useLiveRef(asset);

  useLayoutEffect(() => {
    const el = elementRef.current;
    if (!el || !enabled) return;
    return draggable({
      element: el,
      getInitialData: () => ({
        type: STUDIO_ASSET_DRAG,
        assetId: assetRef.current.id,
      }),
      onGenerateDragPreview: ({ nativeSetDragImage }) => {
        setCustomNativeDragPreview({
          nativeSetDragImage,
          getOffset: pointerOutsideOfPreview({ x: "12px", y: "8px" }),
          render: ({ container }) => {
            const ghost = document.createElement("div");
            ghost.style.width = `${Math.max(48, assetRef.current.widthPx ?? 80)}px`;
            ghost.style.height = "28px";
            ghost.style.borderRadius = "4px";
            ghost.style.background = "rgba(168, 85, 247, 0.45)";
            ghost.style.border = "1px dashed rgba(255,255,255,0.4)";
            ghost.style.fontSize = "10px";
            ghost.style.color = "white";
            ghost.style.padding = "4px 6px";
            ghost.style.overflow = "hidden";
            ghost.style.opacity = "0.9";
            ghost.textContent =
              assetRef.current.label?.slice(0, 24) ??
              assetRef.current.id.slice(0, 8);
            container.append(ghost);
          },
        });
      },
    });
  }, [elementRef, enabled, assetRef]);
}
