"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  openStudioContextMenu,
  useContextMenuStore,
} from "@/stores/context-menu-store";

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/** Blocks the native browser menu app-wide and renders the studio menu. */
export function StudioContextMenuHost() {
  const open = useContextMenuStore((s) => s.open);
  const x = useContextMenuStore((s) => s.x);
  const y = useContextMenuStore((s) => s.y);
  const title = useContextMenuStore((s) => s.title);
  const items = useContextMenuStore((s) => s.items);
  const close = useContextMenuStore((s) => s.close);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function blockNative(e: MouseEvent) {
      const t = e.target;
      if (!(t instanceof Element)) {
        e.preventDefault();
        return;
      }
      // Allow native menu only when explicitly opted in.
      if (t.closest("[data-native-context-menu]")) return;
      e.preventDefault();
    }
    document.addEventListener("contextmenu", blockNative, true);
    return () => document.removeEventListener("contextmenu", blockNative, true);
  }, []);

  useEffect(() => {
    function onFallback(e: MouseEvent) {
      if (!(e.target instanceof Element)) return;
      if (tHasHandled(e.target)) return;
      if (e.target.closest("[data-native-context-menu]")) return;

      const selection = window.getSelection()?.toString() ?? "";
      const items = [
        {
          id: "copy",
          label: "Copiar",
          disabled: !selection.trim(),
          onSelect: () => {
            if (!selection.trim()) return;
            void navigator.clipboard.writeText(selection).catch(() => undefined);
          },
        },
        {
          id: "paste",
          label: "Pegar",
          hint: "En campos de texto",
          onSelect: () => {
            const el = document.activeElement;
            if (
              el instanceof HTMLInputElement ||
              el instanceof HTMLTextAreaElement
            ) {
              void navigator.clipboard.readText().then((text) => {
                const start = el.selectionStart ?? el.value.length;
                const end = el.selectionEnd ?? el.value.length;
                el.setRangeText(text, start, end, "end");
                el.dispatchEvent(new Event("input", { bubbles: true }));
              });
            }
          },
        },
      ];
      openStudioContextMenu(e, { title: "Video Studio", items });
    }

    document.addEventListener("contextmenu", onFallback);
    return () => document.removeEventListener("contextmenu", onFallback);
  }, []);

  const onClose = useEffectEvent(close);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      const panel = panelRef.current;
      if (!panel) return;
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'),
      );
      if (items.length === 0) return;

      const currentIndex = items.findIndex((el) => el === document.activeElement);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next =
          currentIndex < 0
            ? items[0]
            : items[(currentIndex + 1) % items.length];
        next?.focus();
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        const next =
          currentIndex < 0
            ? items[items.length - 1]
            : items[(currentIndex - 1 + items.length) % items.length];
        next?.focus();
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        items[0]?.focus();
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        items[items.length - 1]?.focus();
      }
    }
    function onPointer(e: MouseEvent) {
      const panel = panelRef.current;
      if (panel && e.target instanceof Node && panel.contains(e.target)) return;
      onClose();
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onPointer, true);
    window.addEventListener("scroll", onClose, true);
    const t = window.setTimeout(() => {
      panelRef.current
        ?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')
        ?.focus();
    }, 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onPointer, true);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !panelRef.current) return;
    const panel = panelRef.current;
    const rect = panel.getBoundingClientRect();
    const left = clamp(x, 8, window.innerWidth - rect.width - 8);
    const top = clamp(y, 8, window.innerHeight - rect.height - 8);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }, [open, x, y, items]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={title ?? "Menú contextual"}
      className="fixed z-[80] min-w-[200px] max-w-[280px] rounded-[var(--panel-radius)] border border-border bg-panel py-1 shadow-2xl"
      style={{ left: x, top: y }}
    >
      {title ? (
        <p className="truncate px-3 py-1.5 text-base font-medium uppercase tracking-wide text-muted">
          {title}
        </p>
      ) : null}
      {items.map((item) => (
        <div key={item.id}>
          {item.separatorBefore ? (
            <hr role="separator" className="my-1 border-0 border-t border-border" />
          ) : null}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              item.onSelect();
              close();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (item.disabled) return;
                item.onSelect();
                close();
              }
            }}
            className={`flex w-full flex-col items-start px-3 py-2 text-left outline-none hover:bg-panel-elevated focus-visible:bg-panel-elevated disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent ${
              item.danger ? "text-danger" : "text-foreground"
            }`}
          >
            <span className="text-xs font-medium">{item.label}</span>
            {item.hint ? (
              <span className="mt-0.5 text-base text-muted">{item.hint}</span>
            ) : null}
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}

function tHasHandled(target: Element): boolean {
  return Boolean(target.closest("[data-studio-context-menu]"));
}
