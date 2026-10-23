"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import hotkeys, { type KeyHandler } from "hotkeys-js";
import { ensureHotkeysFilter } from "@/lib/hotkeys/ensureHotkeysFilter";

export type UseHotkeysOptions = {
  enabled?: boolean;
  scope?: string;
  element?: HTMLElement | Document;
  keyup?: boolean;
  keydown?: boolean;
  capture?: boolean;
  splitKey?: string;
  single?: boolean;
};

export function useHotkeys(
  keys: string,
  handler: KeyHandler,
  options: UseHotkeysOptions = {},
  deps: ReadonlyArray<unknown> = [],
) {
  const handlerRef = useRef(handler);
  // Sync every render without listing `handler` as a reactive dep.
  useLayoutEffect(() => {
    handlerRef.current = handler;
  });

  const {
    enabled = true,
    scope,
    element,
    keyup,
    keydown,
    capture,
    splitKey,
    single,
  } = options;

  const depsKey = JSON.stringify(deps);

  useEffect(() => {
    if (!enabled || !keys) return;

    ensureHotkeysFilter();

    const wrapped: KeyHandler = (event, hotkeysEvent) =>
      handlerRef.current(event, hotkeysEvent);

    hotkeys(
      keys,
      { scope, element, keyup, keydown, capture, splitKey, single },
      wrapped,
    );

    return () => {
      hotkeys.unbind(keys, wrapped);
    };
  }, [
    keys,
    enabled,
    scope,
    element,
    keyup,
    keydown,
    capture,
    splitKey,
    single,
    depsKey,
  ]);
}
