"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  IconMaximize,
  IconRedo2,
  IconUndo2,
  IconUpload,
  IconUser,
} from "@/components/icons";
import {
  HeaderMenus,
  type HeaderMenuId,
} from "@/components/editor/HeaderMenus";
import { UserProfileModal } from "@/components/editor/UserProfileModal";
import { useProjectStore } from "@/stores/project-store";
import { useUserStore } from "@/stores/user-store";

type Props = {
  onExport: () => void;
};

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch {
    /* ignore */
  }
}

export function TopBar({ onExport }: Props) {
  const [menu, setMenu] = useState<HeaderMenuId>(null);
  const project = useProjectStore((s) => s.project);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const past = useProjectStore((s) => s.past);
  const future = useProjectStore((s) => s.future);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const hydrateUser = useUserStore((s) => s.hydrate);
  const avatarDataUrl = useUserStore((s) => s.avatarDataUrl);
  const displayName = useUserStore((s) => s.displayName);
  const openProfileModal = useUserStore((s) => s.openProfileModal);

  useEffect(() => {
    hydrateUser();
  }, [hydrateUser]);

  const statusLabel =
    saveStatus === "saving"
      ? "Guardando…"
      : saveStatus === "saved"
        ? "Guardado"
        : saveStatus === "dirty"
          ? "Sin guardar"
          : saveStatus === "error"
            ? "Error al guardar"
            : "Listo";

  const statusClass =
    saveStatus === "error"
      ? "text-danger"
      : saveStatus === "dirty"
        ? "text-muted"
        : saveStatus === "saving"
          ? "text-accent"
          : "text-muted";

  return (
    <header className="flex min-h-14 shrink-0 items-center gap-4 bg-transparent px-5 py-3">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight text-foreground hover:text-accent"
        >
          {/* Decorative mark; link text provides the accessible name */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/logo.svg"
            alt=""
            width={22}
            height={22}
            className="h-[22px] w-[22px] rounded-[5px]"
            draggable={false}
          />
          Video Studio
        </Link>
        <HeaderMenus menu={menu} setMenu={setMenu} onExport={onExport} />
        <Link
          href="/photo"
          className="rounded px-2 py-1 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          Photo
        </Link>
      </div>

      <div className="flex flex-col items-center text-center">
        <span className="max-w-[220px] truncate text-xs font-medium">
          {project?.name ?? "Proyecto sin título"}
        </span>
        <span className={`text-base ${statusClass}`}>{statusLabel}</span>
      </div>

      <div className="flex flex-1 items-center justify-end gap-1.5">
        <button
          type="button"
          title="Deshacer (Ctrl+Z)"
          aria-label="Deshacer"
          disabled={past.length === 0}
          aria-disabled={past.length === 0}
          onClick={() => undo()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-30"
        >
          <IconUndo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Rehacer (Ctrl+Shift+Z)"
          aria-label="Rehacer"
          disabled={future.length === 0}
          aria-disabled={future.length === 0}
          onClick={() => redo()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-30"
        >
          <IconRedo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Pantalla completa de la app"
          aria-label="Pantalla completa de la app"
          onClick={() => void toggleFullscreen()}
          className="rounded p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconMaximize className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onExport()}
          className="ml-1 inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
        >
          <IconUpload className="h-3.5 w-3.5" />
          Exportar
        </button>
        <button
          type="button"
          title={displayName.trim() || "Perfil local"}
          aria-label={displayName.trim() || "Perfil de usuario local"}
          onClick={() => {
            setMenu(null);
            openProfileModal();
          }}
          className="relative ml-1 flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-accent hover:ring-2 hover:ring-accent/40"
        >
          {avatarDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarDataUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <IconUser className="h-4 w-4" />
          )}
        </button>
        <UserProfileModal />
      </div>
    </header>
  );
}
