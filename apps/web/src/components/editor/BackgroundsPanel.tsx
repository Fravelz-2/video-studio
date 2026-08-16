"use client";

import Image from "next/image";
import { useState } from "react";
import { EditableNumber } from "@/components/editor/EditableNumber";
import { Spinner } from "@/components/loading";
import { apiFetch } from "@/lib/api-fetch";
import { withStudioMediaToken } from "@/lib/media-url";
import {
  getWallpaperByIndex,
  WALLPAPER_CATEGORIES,
} from "@/lib/openvid/wallpaper.catalog";
import { getStudio, useProjectStore } from "@/stores/project-store";

export function BackgroundsPanel() {
  const project = useProjectStore((s) => s.project);
  const setLook = useProjectStore((s) => s.setLook);
  const studio = getStudio(project);
  const look = studio.look;
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function onCustomImage(file: File | null) {
    if (!file) return;
    if (!project) {
      setUploadError("Abre o crea un proyecto antes de subir un fondo.");
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("projectId", project.id);
      const res = await apiFetch("/api/assets", { method: "POST", body: fd });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      const url = `/api/media/${data.asset.id}`;
      setLook({
        backgroundKind: "image",
        backgroundImageUrl: url,
        wallpaperIndex: null,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Filtros / Fondos</h2>
        <p className="text-base text-muted">
          Look del canvas — incluye imagen propia
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label="Tipo de fondo"
        >
          {(
            [
              ["none", "Ninguno"],
              ["color", "Color"],
              ["wallpaper", "Wallpaper"],
              ["image", "Imagen"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={look.backgroundKind === k}
              onClick={() => setLook({ backgroundKind: k })}
              className={`rounded px-2 py-1 text-base ${
                look.backgroundKind === k
                  ? "bg-accent text-white"
                  : "border border-border text-muted hover:border-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {look.backgroundKind === "color" ? (
          <label className="block text-base text-muted">
            Color
            <input
              type="color"
              value={look.backgroundColor}
              onChange={(e) => setLook({ backgroundColor: e.target.value })}
              className="mt-1 h-8 w-full cursor-pointer rounded border border-border bg-transparent"
            />
          </label>
        ) : null}

        {look.backgroundKind === "wallpaper" ? (
          <div className="space-y-2">
            {WALLPAPER_CATEGORIES.map((cat) => (
              <div key={cat.id}>
                <p className="mb-1 text-base uppercase text-muted">{cat.label}</p>
                <div className="grid grid-cols-3 gap-1">
                  {cat.items.slice(0, 9).map((item) => (
                    <button
                      key={item.index}
                      type="button"
                      aria-label={`Wallpaper ${item.filename}`}
                      aria-pressed={look.wallpaperIndex === item.index}
                      onClick={() =>
                        setLook({
                          backgroundKind: "wallpaper",
                          wallpaperIndex: item.index,
                          backgroundImageUrl: null,
                        })
                      }
                      className={`relative aspect-video overflow-hidden rounded border ${
                        look.wallpaperIndex === item.index
                          ? "border-accent"
                          : "border-border"
                      }`}
                    >
                      <Image
                        src={item.previewUrl}
                        alt=""
                        fill
                        sizes="120px"
                        className="object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {look.wallpaperIndex != null ? (
              <p className="truncate text-base text-muted">
                {getWallpaperByIndex(look.wallpaperIndex)?.filename}
              </p>
            ) : null}
          </div>
        ) : null}

        {look.backgroundKind === "image" ? (
          <div className="space-y-2">
            <label
              className="flex cursor-pointer items-center justify-center rounded-md border border-dashed border-border px-3 py-6 text-base text-muted hover:border-accent hover:text-accent"
              aria-busy={uploading}
            >
              {uploading ? (
                <span className="inline-flex items-center gap-1.5">
                  <Spinner size="sm" />
                  Subiendo…
                </span>
              ) : (
                "Subir imagen de fondo"
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  void onCustomImage(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
            </label>
            {look.backgroundImageUrl ? (
              <div className="relative h-40 overflow-hidden rounded border border-border">
                <Image
                  src={withStudioMediaToken(look.backgroundImageUrl)}
                  alt="Fondo personalizado"
                  fill
                  unoptimized
                  sizes="100vw"
                  className="object-cover"
                />
              </div>
            ) : (
              <p className="text-base text-muted">
                Elige una imagen JPG/PNG/WebP para el lienzo.
              </p>
            )}
            {uploadError ? (
              <p className="text-xs text-danger">{uploadError}</p>
            ) : null}
          </div>
        ) : null}

        {(
          [
            ["blur", "Blur", 0, 40],
            ["padding", "Padding", 0, 30],
            ["cornerRadius", "Corners", 0, 48],
            ["shadow", "Shadow", 0, 40],
          ] as const
        ).map(([key, label, min, max]) => (
          <div key={key} className="text-base text-muted">
            <span className="mb-1 flex justify-between">
              <span>{label}</span>
              <EditableNumber
                value={look[key]}
                min={min}
                max={max}
                step={1}
                title={label}
                onChange={(v) => setLook({ [key]: v })}
              />
            </span>
            <input
              type="range"
              min={min}
              max={max}
              value={look[key]}
              aria-label={label}
              onChange={(e) => setLook({ [key]: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </div>
        ))}      </div>
    </div>
  );
}
