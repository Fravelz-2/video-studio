"use client";

import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { useLayoutEffect, useState, type RefObject } from "react";
import {
  isStudioAssetDrag,
  STUDIO_LIBRARY_FOLDER_DROP,
} from "@/lib/drag-and-drop/types";
import { useLiveRef } from "@/lib/drag-and-drop/useLiveRef";

type Handlers = {
  /** Current folder of an asset (`null` = root). */
  getAssetFolderId: (assetId: string) => string | null;
  onAssetDrop: (assetId: string) => void;
};

/**
 * Drop target for library folders (`folderId`) or root (`folderId: null`).
 * Accepts studio asset drags and highlights while valid.
 */
export function useLibraryFolderDropTarget(
  elementRef: RefObject<HTMLElement | null>,
  folderId: string | null,
  handlers: Handlers,
  enabled = true,
) {
  const [isOver, setIsOver] = useState(false);
  const folderIdRef = useLiveRef(folderId);
  const handlersRef = useLiveRef(handlers);

  useLayoutEffect(() => {
    const el = elementRef.current;
    if (!el || !enabled) return;

    return dropTargetForElements({
      element: el,
      getData: () => ({
        type: STUDIO_LIBRARY_FOLDER_DROP,
        folderId: folderIdRef.current,
      }),
      canDrop: ({ source }) => {
        if (!isStudioAssetDrag(source)) return false;
        const current = handlersRef.current.getAssetFolderId(
          source.data.assetId,
        );
        return current !== folderIdRef.current;
      },
      onDragEnter: ({ source }) => {
        if (!isStudioAssetDrag(source)) return;
        const current = handlersRef.current.getAssetFolderId(
          source.data.assetId,
        );
        setIsOver(current !== folderIdRef.current);
      },
      onDragLeave: () => setIsOver(false),
      onDrop: ({ source }) => {
        setIsOver(false);
        if (!isStudioAssetDrag(source)) return;
        const current = handlersRef.current.getAssetFolderId(
          source.data.assetId,
        );
        if (current === folderIdRef.current) return;
        handlersRef.current.onAssetDrop(source.data.assetId);
      },
    });
  }, [elementRef, enabled, folderId, folderIdRef, handlersRef]);

  return { isOver };
}
