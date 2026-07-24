"use client";

import { getWallpaperByIndex, WALLPAPER_CATEGORIES } from "@/lib/openvid/wallpaper.catalog";
import { getStudio, useProjectStore } from "@/stores/project-store";

export function BackgroundsPanel() {
  const project = useProjectStore((s) => s.project);
  const setLook = useProjectStore((s) => s.setLook);
  const studio = getStudio(project);
  const look = studio.look;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-3 py-2">
        <h2 className="text-sm font-medium">Filtros / Fondos</h2>
        <p className="text-[10px] text-muted">Look del canvas (OpenVid)</p>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2">
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["none", "Ninguno"],
              ["color", "Color"],
              ["wallpaper", "Wallpaper"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setLook({ backgroundKind: k })}
              className={`rounded px-2 py-1 text-[10px] ${
                look.backgroundKind === k
                  ? "bg-accent text-white"
                  : "border border-border text-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {look.backgroundKind === "color" ? (
          <label className="block text-[11px] text-muted">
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
                <p className="mb-1 text-[10px] uppercase text-muted">{cat.label}</p>
                <div className="grid grid-cols-3 gap-1">
                  {cat.items.slice(0, 9).map((item) => (
                    <button
                      key={item.index}
                      type="button"
                      onClick={() =>
                        setLook({
                          backgroundKind: "wallpaper",
                          wallpaperIndex: item.index,
                        })
                      }
                      className={`aspect-video overflow-hidden rounded border ${
                        look.wallpaperIndex === item.index
                          ? "border-accent"
                          : "border-border"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={item.filename}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {look.wallpaperIndex != null ? (
              <p className="truncate text-[10px] text-muted">
                {getWallpaperByIndex(look.wallpaperIndex)?.filename}
              </p>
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
          <label key={key} className="block text-[11px] text-muted">
            <span className="mb-1 flex justify-between">
              <span>{label}</span>
              <span>{look[key]}</span>
            </span>
            <input
              type="range"
              min={min}
              max={max}
              value={look[key]}
              onChange={(e) => setLook({ [key]: Number(e.target.value) })}
              className="studio-slider w-full"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
