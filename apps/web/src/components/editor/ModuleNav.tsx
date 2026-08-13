"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  IconBot,
  IconClapperboard,
  IconMusic,
  IconSettings,
  IconShapes,
  IconSlidersHorizontal,
  IconSmartphone,
  IconType,
  IconUpload,
  IconUser,
} from "@/components/icons";
import { StudioMenus } from "@/components/editor/StudioMenus";
import { UserProfileModal } from "@/components/editor/UserProfileModal";
import type { EditorModuleId } from "@/stores/project-store";
import { useProjectStore } from "@/stores/project-store";
import { useUserStore } from "@/stores/user-store";
import { useAccount } from "@/components/AuthGate";

const MODULES: Array<{
  id: EditorModuleId;
  label: string;
  Icon: typeof IconClapperboard;
  disabled?: boolean;
  /** Last-mile Automate tools get priority; satellites stay available but secondary. */
  satellite?: boolean;
}> = [
  { id: "ia", label: "IA", Icon: IconBot },
  { id: "texto", label: "Subs", Icon: IconType },
  { id: "medios", label: "Medios", Icon: IconClapperboard },
  { id: "audio", label: "Audio", Icon: IconMusic },
  { id: "elementos", label: "Elementos", Icon: IconShapes, satellite: true },
  { id: "filtros", label: "Fondos", Icon: IconSlidersHorizontal, satellite: true },
  { id: "mockups", label: "Mockups", Icon: IconSmartphone, satellite: true },
];

const FOOTER_MODULES: typeof MODULES = [
  { id: "ajustes", label: "Ajustes", Icon: IconSettings },
];

function ModuleButton({
  id,
  label,
  Icon,
  disabled,
  satellite,
  active,
  onSelect,
  compact,
}: {
  id: EditorModuleId;
  label: string;
  Icon: typeof IconClapperboard;
  disabled?: boolean;
  satellite?: boolean;
  active: boolean;
  onSelect: (id: EditorModuleId) => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      title={
        disabled
          ? `${label} (próximamente)`
          : satellite
            ? `${label} (satélite — no foco Automate)`
            : label
      }
      disabled={disabled}
      onClick={() => onSelect(id)}
      className={`flex shrink-0 flex-col items-center gap-1 rounded-md text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        compact
          ? "min-h-11 min-w-[4.25rem] px-2 py-1.5"
          : "min-w-0 px-1.5 py-2.5"
      } ${
        active
          ? "bg-accent-soft text-accent"
          : satellite
            ? "text-muted/70 hover:bg-panel-elevated hover:text-muted"
            : "text-muted hover:bg-panel-elevated hover:text-foreground"
      }`}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden />
      <span className="w-full max-w-full text-center text-xs leading-tight break-words [overflow-wrap:anywhere]">
        {label}
      </span>
    </button>
  );
}

function ExportButton({
  onExport,
  compact,
}: {
  onExport: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      title="Exportar"
      aria-label="Exportar"
      onClick={() => onExport()}
      className={`flex shrink-0 flex-col items-center gap-1 rounded-md bg-accent text-xs font-medium text-white transition-colors hover:bg-accent-hover ${
        compact
          ? "min-h-11 min-w-[4.25rem] px-2 py-1.5"
          : "min-w-0 px-1.5 py-2.5"
      }`}
    >
      <IconUpload className="h-5 w-5 shrink-0" aria-hidden />
      <span className="w-full max-w-full text-center text-xs leading-tight break-words [overflow-wrap:anywhere]">
        Exportar
      </span>
    </button>
  );
}

function ProfileButton({ compact }: { compact?: boolean }) {
  const avatarDataUrl = useUserStore((s) => s.avatarDataUrl);
  const displayName = useUserStore((s) => s.displayName);
  const openProfileModal = useUserStore((s) => s.openProfileModal);
  const account = useAccount();
  const planLabel =
    account?.user.plan === "pro"
      ? "Pro"
      : account
        ? "Gratis"
        : displayName.trim() || "Perfil";

  return (
    <button
      type="button"
      title={account?.user.email || displayName.trim() || "Perfil"}
      aria-label={account?.user.email || displayName.trim() || "Perfil de usuario"}
      onClick={() => openProfileModal()}
      className={`flex shrink-0 flex-col items-center gap-1 rounded-md text-xs text-muted transition-colors hover:bg-panel-elevated hover:text-foreground ${
        compact
          ? "min-h-11 min-w-[4.25rem] px-2 py-1.5"
          : "min-w-0 px-1.5 py-2.5"
      }`}
    >
      <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-accent">
        {avatarDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarDataUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <IconUser className="h-3.5 w-3.5" />
        )}
      </span>
      <span className="w-full max-w-full text-center text-xs leading-tight break-words [overflow-wrap:anywhere]">
        {planLabel}
      </span>
    </button>
  );
}

type Props = {
  variant?: "rail" | "bottom";
  onExport: () => void;
};

export function ModuleNav({ variant = "rail", onExport }: Props) {
  const activeModule = useProjectStore((s) => s.activeModule);
  const setActiveModule = useProjectStore((s) => s.setActiveModule);
  const openModule = useProjectStore((s) => s.openModule);
  const hydrateUser = useUserStore((s) => s.hydrate);

  useEffect(() => {
    hydrateUser();
  }, [hydrateUser]);

  function onSelect(id: EditorModuleId) {
    if (variant === "bottom") {
      openModule(id);
      return;
    }
    setActiveModule(id);
  }

  if (variant === "bottom") {
    return (
      <>
        <nav
          className="flex shrink-0 items-end gap-1 border-t border-border bg-panel px-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
          aria-label="Módulos"
        >
          {/* Menus sit outside the scroll strip so the flyout is not clipped. */}
          <StudioMenus onExport={onExport} variant="bottom" />
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {MODULES.map((m) => (
              <ModuleButton
                key={m.id}
                {...m}
                compact
                active={activeModule === m.id}
                onSelect={onSelect}
              />
            ))}
            <ExportButton onExport={onExport} compact />
            {FOOTER_MODULES.map((m) => (
              <ModuleButton
                key={m.id}
                {...m}
                compact
                active={activeModule === m.id}
                onSelect={onSelect}
              />
            ))}
            <ProfileButton compact />
          </div>
        </nav>
        <UserProfileModal />
      </>
    );
  }

  return (
    <>
      <nav
        className="flex w-28 shrink-0 flex-col items-stretch gap-1 overflow-visible rounded-[var(--panel-radius)] bg-panel px-1.5 py-4"
        aria-label="Módulos"
      >
        <Link
          href="/"
          title="Video Studio — inicio"
          className="mb-1 flex shrink-0 flex-col items-center gap-1 rounded-md px-1.5 py-2 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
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
          <span className="text-center leading-tight">Studio</span>
        </Link>
        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {MODULES.map((m) => (
            <ModuleButton
              key={m.id}
              {...m}
              active={activeModule === m.id}
              onSelect={onSelect}
            />
          ))}
        </div>
        <div className="mt-auto flex shrink-0 flex-col gap-1 overflow-visible pt-2">
          <StudioMenus onExport={onExport} variant="rail" />
          <ExportButton onExport={onExport} />
          {FOOTER_MODULES.map((m) => (
            <ModuleButton
              key={m.id}
              {...m}
              active={activeModule === m.id}
              onSelect={onSelect}
            />
          ))}
          <ProfileButton />
        </div>
      </nav>
      <UserProfileModal />
    </>
  );
}
