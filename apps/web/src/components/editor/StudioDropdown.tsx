"use client";

import {
  useEffect,
  useRef,
  type ReactNode,
} from "react";

type DropdownProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  className?: string;
};

export function StudioDropdown({
  open,
  onClose,
  children,
  align = "left",
  className = "",
}: DropdownProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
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
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    // Defer so the opening click does not immediately close.
    const t = window.setTimeout(() => {
      window.addEventListener("mousedown", onPointer);
    }, 0);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      role="menu"
      className={`absolute top-full z-50 mt-1 min-w-[220px] rounded-[var(--panel-radius)] border border-border bg-panel py-1 shadow-xl ${
        align === "right" ? "right-0" : "left-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function DropdownItem({
  label,
  hint,
  onClick,
  danger,
}: {
  label: string;
  hint?: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full flex-col items-start px-3 py-2 text-left hover:bg-panel-elevated ${
        danger ? "text-danger" : "text-foreground"
      }`}
    >
      <span className="text-xs font-medium">{label}</span>
      {hint ? (
        <span className="mt-0.5 text-base text-muted">{hint}</span>
      ) : null}
    </button>
  );
}

export function DropdownSeparator() {
  return <div className="my-1 border-t border-border" role="separator" />;
}
