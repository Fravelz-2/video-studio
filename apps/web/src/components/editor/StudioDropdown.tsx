"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

type DropdownProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  /** Open below (default), above, or to the right of the trigger */
  side?: "bottom" | "top" | "right";
  className?: string;
  /** DOM id of this menu panel (for aria-controls on the trigger) */
  id?: string;
  /** id of the trigger for aria-labelledby */
  triggerId?: string;
};

export function StudioDropdown({
  open,
  onClose,
  children,
  align = "left",
  side = "bottom",
  className = "",
  id: idProp,
  triggerId,
}: DropdownProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const autoId = useId();
  const menuId = idProp ?? autoId;
  const onCloseEvent = useEffectEvent(onClose);

  useEffect(() => {
    if (!open) return;

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseEvent();
        if (triggerId) {
          document.getElementById(triggerId)?.focus();
        }
        return;
      }
      const panel = panelRef.current;
      if (!panel) return;
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>('[role="menuitem"]'),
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
      const el = panelRef.current;
      if (!el) return;
      const root = el.parentElement;
      if (
        e.target instanceof Node &&
        root &&
        !root.contains(e.target)
      ) {
        onCloseEvent();
      }
    }

    window.addEventListener("keydown", onKey);
    const t = window.setTimeout(() => {
      window.addEventListener("mousedown", onPointer);
      const first = panelRef.current?.querySelector<HTMLElement>(
        '[role="menuitem"]',
      );
      first?.focus();
    }, 0);

    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [open, triggerId]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      id={menuId}
      role="menu"
      aria-labelledby={triggerId}
      className={`absolute z-50 min-w-[220px] rounded-[var(--panel-radius)] border border-border bg-panel py-1 shadow-xl ${
        side === "right"
          ? "left-full top-0 ml-1"
          : side === "top"
            ? "bottom-full mb-1"
            : "top-full mt-1"
      } ${
        side === "right"
          ? ""
          : align === "right"
            ? "right-0"
            : "left-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function DropdownItem({
  label,
  hint,
  shortcut,
  onClick,
  danger,
  active,
  checked,
  submenu,
}: {
  label: string;
  hint?: string;
  shortcut?: string;
  onClick: () => void;
  danger?: boolean;
  active?: boolean;
  checked?: boolean;
  submenu?: boolean;
}) {
  const role =
    checked != null
      ? "menuitemcheckbox"
      : active != null
        ? "menuitemradio"
        : "menuitem";
  const ariaChecked = checked ?? active;

  return (
    <button
      type="button"
      role={role}
      aria-checked={ariaChecked}
      aria-haspopup={submenu ? "menu" : undefined}
      onClick={onClick}
      onKeyDown={(e: ReactKeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left outline-none hover:bg-panel-elevated focus-visible:bg-panel-elevated ${
        danger
          ? "text-danger"
          : active || checked
            ? "bg-accent-soft text-accent"
            : "text-foreground"
      }`}
    >
      <span className="flex min-w-0 flex-col items-start">
        <span className="text-xs font-medium">{label}</span>
        {hint ? (
          <span className="mt-0.5 text-base text-muted">{hint}</span>
        ) : null}
      </span>
      {shortcut || submenu ? (
        <span className="mt-0.5 shrink-0 font-mono text-base text-muted" aria-hidden>
          {submenu ? "→" : shortcut}
        </span>
      ) : null}
    </button>
  );
}

export function DropdownSeparator() {
  return (
    <hr className="my-1 border-0 border-t border-border" />
  );
}

/** Expose generated menu id pairing — consumers can pass triggerId into StudioDropdown. */
export function useMenuIds() {
  const triggerId = useId();
  return { triggerId };
}
