"use client";

import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { useLayoutEffect, useRef, type RefObject } from "react";
import {
  isStudioCanvasDrag,
  isStudioCatalogElementDrag,
  STUDIO_CANVAS_DRAG,
  STUDIO_CANVAS_DROP,
  type StudioCatalogElementDragData,
} from "@/lib/drag-and-drop/types";
import { useLiveRef } from "@/lib/drag-and-drop/useLiveRef";

export function useCanvasElementDraggable(
  elementRef: RefObject<HTMLElement | null>,
  elementId: string,
  enabled = true,
) {
  const idRef = useLiveRef(elementId);

  useLayoutEffect(() => {
    const el = elementRef.current;
    if (!el || !enabled) return;
    return draggable({
      element: el,
      getInitialData: () => ({
        type: STUDIO_CANVAS_DRAG,
        elementId: idRef.current,
      }),
    });
  }, [elementRef, enabled, idRef]);
}

type CanvasLayerHandlers = {
  onMove: (elementId: string, xPct: number, yPct: number) => void;
  onDragStart: (elementId: string) => void;
  onDragEnd: () => void;
  onCatalogDrop?: (
    data: StudioCatalogElementDragData,
    xPct: number,
    yPct: number,
  ) => void;
};

export function useCanvasDropLayer(
  layerRef: RefObject<HTMLElement | null>,
  handlers: CanvasLayerHandlers,
) {
  const handlersRef = useLiveRef(handlers);
  const offsetRef = useRef({ ox: 0, oy: 0 });

  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    const drop = dropTargetForElements({
      element: layer,
      getData: () => ({ type: STUDIO_CANVAS_DROP }),
      canDrop: ({ source }) =>
        isStudioCanvasDrag(source) || isStudioCatalogElementDrag(source),
    });

    const monitor = monitorForElements({
      canMonitor: ({ source }) =>
        isStudioCanvasDrag(source) || isStudioCatalogElementDrag(source),
      onDragStart: ({ source, location }) => {
        if (!isStudioCanvasDrag(source)) return;
        const el = document.querySelector(
          `[data-canvas-el="${source.data.elementId}"]`,
        ) as HTMLElement | null;
        const rect = layer.getBoundingClientRect();
        if (el && rect.width > 0 && rect.height > 0) {
          const er = el.getBoundingClientRect();
          offsetRef.current = {
            ox:
              ((location.current.input.clientX - er.left) / rect.width) * 100,
            oy:
              ((location.current.input.clientY - er.top) / rect.height) * 100,
          };
        } else {
          offsetRef.current = { ox: 0, oy: 0 };
        }
        handlersRef.current.onDragStart(source.data.elementId);
      },
      onDrag: ({ source, location }) => {
        if (!isStudioCanvasDrag(source)) return;
        const rect = layer.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const x =
          ((location.current.input.clientX - rect.left) / rect.width) * 100 -
          offsetRef.current.ox;
        const y =
          ((location.current.input.clientY - rect.top) / rect.height) * 100 -
          offsetRef.current.oy;
        handlersRef.current.onMove(
          source.data.elementId,
          Math.max(0, Math.min(90, x)),
          Math.max(0, Math.min(90, y)),
        );
      },
      onDrop: ({ source, location }) => {
        if (isStudioCatalogElementDrag(source)) {
          const rect = layer.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const x =
              ((location.current.input.clientX - rect.left) / rect.width) * 100;
            const y =
              ((location.current.input.clientY - rect.top) / rect.height) * 100;
            handlersRef.current.onCatalogDrop?.(
              source.data,
              Math.max(0, Math.min(90, x - 9)),
              Math.max(0, Math.min(90, y - 9)),
            );
          }
          return;
        }
        handlersRef.current.onDragEnd();
      },
    });

    return () => {
      drop();
      monitor();
    };
  }, [layerRef, handlersRef]);
}
