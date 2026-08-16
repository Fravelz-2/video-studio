"use client";

import { useId, useRef, useState } from "react";
import { IconUser } from "@/components/icons";
import { Spinner } from "@/components/loading";
import { StudioDialog } from "@/components/editor/StudioDialog";
import { useUserStore } from "@/stores/user-store";
import { useAccount } from "@/components/AuthGate";
import { signOut } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";

export function UserProfileModal() {
  const open = useUserStore((s) => s.profileModalOpen);
  const closeProfileModal = useUserStore((s) => s.closeProfileModal);
  const displayName = useUserStore((s) => s.displayName);
  const avatarDataUrl = useUserStore((s) => s.avatarDataUrl);
  const setDisplayName = useUserStore((s) => s.setDisplayName);
  const setAvatarFromFile = useUserStore((s) => s.setAvatarFromFile);
  const clearAvatar = useUserStore((s) => s.clearAvatar);
  const account = useAccount();

  const fileInputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [nameDraft, setNameDraft] = useState(displayName);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [syncedOpen, setSyncedOpen] = useState(open);
  if (open !== syncedOpen) {
    setSyncedOpen(open);
    if (open) {
      setNameDraft(displayName);
      setUploadError(null);
    }
  }

  function commitName() {
    const trimmed = nameDraft.trim();
    if (trimmed !== displayName) setDisplayName(trimmed);
    else if (nameDraft !== trimmed) setNameDraft(trimmed);
  }

  async function onFileChange(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setUploadError("Elige un archivo de imagen.");
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      await setAvatarFromFile(file);
    } catch {
      setUploadError("No se pudo procesar la imagen.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <StudioDialog
      open={open}
      title="Perfil de usuario"
      onClose={closeProfileModal}
    >
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-accent">
            {avatarDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarDataUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <IconUser className="h-8 w-8" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <input
              ref={fileRef}
              id={fileInputId}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void onFileChange(e.target.files?.[0] ?? null)}
            />
            <label
              htmlFor={fileInputId}
              className={`inline-flex cursor-pointer items-center rounded-md border border-border bg-panel-elevated px-3 py-1.5 text-xs font-medium hover:border-accent hover:text-foreground ${
                uploading ? "pointer-events-none opacity-50" : ""
              }`}
            >
              {uploading ? (
                <span className="inline-flex items-center gap-1.5">
                  <Spinner size="sm" />
                  Subiendo…
                </span>
              ) : (
                "Subir foto de perfil"
              )}
            </label>
            {avatarDataUrl ? (
              <button
                type="button"
                onClick={clearAvatar}
                className="ml-2 text-xs text-muted hover:text-danger"
                aria-label="Quitar foto de perfil"
              >
                Quitar
              </button>
            ) : null}
            {uploadError ? (
              <p className="text-base text-danger">{uploadError}</p>
            ) : null}
          </div>
        </div>

        <label className="block text-base text-muted" htmlFor={`${fileInputId}-name`}>
          Nombre de usuario
          <input
            id={`${fileInputId}-name`}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitName();
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder="Tu nombre"
            maxLength={64}
            autoComplete="nickname"
            className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs text-foreground outline-none focus:border-accent"
          />
        </label>

        {account ? (
          <div className="space-y-2 border-t border-border pt-3 text-sm">
            <p>
              Plan:{" "}
              <strong>
                {account.user.plan === "pro" ? "Pro" : "Gratis"}
              </strong>
              {account.user.email ? (
                <span className="text-muted"> · {account.user.email}</span>
              ) : null}
            </p>
            <p className="text-muted">
              Almacenamiento:{" "}
              {(Number(account.usage.storageBytes) / 1024 ** 3).toFixed(2)} GB
              {" / "}
              {(Number(account.limits.storageBytes) / 1024 ** 3).toFixed(0)} GB
              {" · "}
              Proyectos: {account.usage.projects}
              {account.limits.maxProjects != null
                ? ` / ${account.limits.maxProjects}`
                : " (ilimitados)"}
              {" · "}
              Cola: {account.usage.queuedOrRunningJobs ?? account.usage.runningJobs}
              {" / "}
              {account.limits.maxQueuedJobs}
            </p>
            {account.user.plan === "free" ? (
              <p className="text-muted">
                Para Pro, el admin activa el plan en la base de datos.
              </p>
            ) : null}
            {account.user.kind === "user" ? (
              <button
                type="button"
                className="text-xs text-muted hover:text-danger"
                onClick={() => {
                  void (async () => {
                    try {
                      const auth = getFirebaseAuth();
                      if (auth) await signOut(auth);
                      await fetch("/api/auth/session", { method: "DELETE" });
                    } catch {
                      /* still leave the session UI */
                    }
                    window.location.href = "/login";
                  })();
                }}
              >
                Cerrar sesión
              </button>
            ) : null}
          </div>
        ) : (
          <p className="border-t border-border pt-3 text-base text-muted">
            Perfil local (token de estudio).
          </p>
        )}
      </div>
    </StudioDialog>
  );
}
