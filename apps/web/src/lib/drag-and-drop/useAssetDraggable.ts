"use client";

import { draggable } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { useLayoutEffect, type RefObject } from "react";
import { STUDIO_ASSET_DRAG } from "@/lib/drag-and-drop/types";
import { useLiveRef } from "@/lib/drag-and-drop/useLiveRef";

export function useAssetDraggable(
  elementRef: RefObject<HTMLElement | null>,
  assetId: string,
  enabled = true,
) {
  const idRef = useLiveRef(assetId);

  useLayoutEffect(() => {
    const el = elementRef.current;
    if (!el || !enabled) return;
    return draggable({
      element: el,
      getInitialData: () => ({
        type: STUDIO_ASSET_DRAG,
        assetId: idRef.current,
      }),
    });
  }, [elementRef, enabled, idRef]);
}
