"use client";

import { create } from "zustand";

export type StudioContextMenuItem = {
  id: string;
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
};

type OpenPayload = {
  x: number;
  y: number;
  items: StudioContextMenuItem[];
  title?: string;
};

type ContextMenuState = {
  open: boolean;
  x: number;
  y: number;
  title: string | null;
  items: StudioContextMenuItem[];
  openAt: (payload: OpenPayload) => void;
  close: () => void;
};

export const useContextMenuStore = create<ContextMenuState>((set) => ({
  open: false,
  x: 0,
  y: 0,
  title: null,
  items: [],
  openAt: ({ x, y, items, title }) =>
    set({
      open: true,
      x,
      y,
      title: title ?? null,
      items,
    }),
  close: () => set({ open: false, items: [], title: null }),
}));

/** Open a custom menu and block the browser context menu. */
export function openStudioContextMenu(
  e: { preventDefault: () => void; clientX: number; clientY: number },
  payload: Omit<OpenPayload, "x" | "y">,
) {
  e.preventDefault();
  useContextMenuStore.getState().openAt({
    x: e.clientX,
    y: e.clientY,
    ...payload,
  });
}
