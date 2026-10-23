"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import hotkeys, { type KeyHandler } from "hotkeys-js";
import { ensureHotkeysFilter } from "@/lib/hotkeys/ensureHotkeysFilter";

type Options = {
  enabled?: boolean;
};

export function useHotkeysOnElement(
  elementRef: RefObject<HTMLElement | null>,
  keys: string,
  handler: KeyHandler,
  options: Options = {},
  deps: ReadonlyArray<unknown> = [],
) {
  const handlerRef = useRef(handler);

  useLayoutEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  const { enabled = true } = options;
  const depsKey = JSON.stringify(deps);

  useLayoutEffect(() => {
    if (!enabled || !keys) return;

    const element = elementRef.current;
    if (!element) return;

    ensureHotkeysFilter();

    const wrapped: KeyHandler = (event, hotkeysEvent) =>
      handlerRef.current(event, hotkeysEvent);

    hotkeys(keys, { element }, wrapped);

    return () => {
      hotkeys.unbind(keys, wrapped);
    };
  }, [elementRef, keys, enabled, depsKey]);
}
