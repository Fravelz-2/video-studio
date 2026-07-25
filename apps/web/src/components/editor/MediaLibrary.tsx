"use client";

import { useMemo, useRef, useState } from "react";
import {
  IconChevronDown,
  IconFilm,
  IconFilter,
  IconImage,
  IconMusic,
  IconSearch,
  IconUpload,
} from "@/components/icons";
import type { EditorAsset } from "@/stores/project-store";
import { useProjectStore } from "@/stores/project-store";
import { RecordingPanel } from "@/components/editor/RecordingPanel";
import { useAssetDraggable } from "@/lib/drag-and-drop";

type Props = { projectId: string };

type KindFilter = "all" | "video" | "audio" | "image";

function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function AssetThumb({ asset }: { asset: EditorAsset }) {
  if (asset.kind === "audio") {
    return (
      <div className="flex h-full w-full items-center justify-center bg-audio-soft text-audio">
        <IconMusic className="h-8 w-8" />
      </div>
    );
  }
  if (asset.kind === "image") {
    return (
      <div className="relative h-full w-full bg-panel-elevated">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/api/media/${asset.id}`}
          alt={asset.originalName}
          className="h-full w-full object-cover"
          draggable={false}
        />
        <span className="absolute right-1 top-1 rounded bg-black/60 p-0.5 text-white">
          <IconImage className="h-3 w-3" />
        </span>
      </div>
    );
  }
  return (
    <div className="relative h-full w-full bg-black">
      <video
        src={`/api/media/${asset.id}`}
        className="h-full w-full object-cover"
        muted
        preload="metadata"
        draggable={false}
      />
      <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-base text-white">
        {formatDuration(asset.probe?.durationSec) || (
          <IconFilm className="inline h-3 w-3" />
        )}
      </span>
    </div>
  );
}

function AssetCard({
  asset,
  onPlace,
}: {
  asset: EditorAsset;
  onPlace: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useAssetDraggable(
    ref,
    { id: asset.id, label: asset.originalName, widthPx: 96 },
    true,
  );

  return (
    <button
      ref={ref}
      type="button"
      onDoubleClick={onPlace}
      className="group cursor-grab overflow-hidden rounded-md border border-border bg-panel-elevated text-left active:cursor-grabbing"
      title={`${asset.originalName} — arrastra al timeline o doble clic`}
    >
      <div className="aspect-video">
        <AssetThumb asset={asset} />
      </div>
      <p className="truncate px-1.5 py-1 text-base text-muted">
        {asset.originalName}
      </p>
    </button>
  );
}

export function MediaLibrary({ projectId }: Props) {
  const assets = useProjectStore((s) => s.assets);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);
  const [tab, setTab] = useState<"importar" | "grabar">("importar");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    return assets.filter((a) => {
      if (kindFilter !== "all" && a.kind !== kindFilter) return false;
      if (!query.trim()) return true;
      return a.originalName.toLowerCase().includes(query.toLowerCase());
    });
  }, [assets, kindFilter, query]);

  async function probeDuration(
    assetId: string,
    kind: EditorAsset["kind"],
  ): Promise<number | null> {
    if (kind !== "video" && kind !== "audio") return kind === "image" ? 5 : null;
    return new Promise((resolve) => {
      const el = document.createElement(kind === "audio" ? "audio" : "video");
      el.preload = "metadata";
      el.src = `/api/media/${assetId}`;
      const done = (v: number | null) => {
        el.removeAttribute("src");
        el.load();
        resolve(v);
      };
      el.onloadedmetadata = () =>
        done(Number.isFinite(el.duration) ? el.duration : null);
      el.onerror = () => done(null);
      setTimeout(() => done(null), 8000);
    });
  }

  async function onImport(file: File) {
    setImporting(true);
    setImportError(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("projectId", projectId);
      const res = await fetch("/api/assets", { method: "POST", body: fd });
      if (!res.ok) {
        setImportError("No se pudo importar el archivo");
        return;
      }
      const data = await res.json();
      let next: EditorAsset = {
        id: data.asset.id,
        kind: data.asset.kind,
        originalName: data.asset.originalName,
        mimeType: data.asset.mimeType,
        bytes: data.asset.bytes,
        probe: data.asset.probe ?? {
          durationSec: null,
          width: null,
          height: null,
          fps: null,
          videoCodec: null,
          audioCodec: null,
        },
      };
      if (next.probe.durationSec == null) {
        const durationSec = await probeDuration(next.id, next.kind);
        if (durationSec != null) {
          next = {
            ...next,
            probe: { ...next.probe, durationSec },
          };
        }
      }
      const current = useProjectStore.getState().assets;
      useProjectStore
        .getState()
        .setAssets([next, ...current.filter((a) => a.id !== next.id)]);
      placeAssetOnTimeline(next);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Biblioteca</h2>
      </div>

      <div className="flex border-b border-border">
        <button
          type="button"
          onClick={() => setTab("importar")}
          className={`flex-1 px-2 py-1.5 text-xs ${
            tab === "importar"
              ? "border-b-2 border-accent text-accent"
              : "text-muted"
          }`}
        >
          Importar
        </button>
        <button
          type="button"
          onClick={() => setTab("grabar")}
          className={`flex-1 px-2 py-1.5 text-xs ${
            tab === "grabar"
              ? "border-b-2 border-accent text-accent"
              : "text-muted"
          }`}
        >
          Grabar
        </button>
      </div>

      <div className="flex flex-col gap-2 border-b border-border px-6 py-4">
        <div className="relative">
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as KindFilter)}
            className="w-full appearance-none rounded-md border border-border bg-panel-elevated py-1.5 pl-2 pr-7 text-xs outline-none focus:border-accent"
          >
            <option value="all">Todos los medios</option>
            <option value="video">Video</option>
            <option value="audio">Audio</option>
            <option value="image">Imágenes</option>
          </select>
          <IconChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
        </div>
        <div className="flex gap-1">
          <div className="relative flex-1">
            <IconSearch className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar…"
              className="w-full rounded-md border border-border bg-panel-elevated py-1.5 pl-7 pr-2 text-xs outline-none focus:border-accent"
            />
          </div>
          <button
            type="button"
            className="rounded-md border border-border p-1.5 text-muted hover:text-foreground"
            title="Mostrar solo vídeo"
            onClick={() => setKindFilter("video")}
          >
            <IconFilter className="h-3.5 w-3.5" />
          </button>
        </div>
        {importError ? (
          <p className="text-base text-danger">{importError}</p>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept="video/*,audio/*,image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImport(f);
            e.target.value = "";
          }}
        />
      </div>

      {tab === "grabar" ? (
        <RecordingPanel projectId={projectId} />
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto px-6 py-4"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void onImport(f);
          }}
        >
          {filtered.length === 0 ? (
            <button
              type="button"
              disabled={importing}
              onClick={() => inputRef.current?.click()}
              className={`flex min-h-[180px] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-8 text-center transition-colors ${
                dragOver
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border text-muted hover:border-accent hover:text-accent"
              }`}
            >
              <IconUpload className="h-8 w-8 opacity-70" />
              <p className="text-sm font-medium text-foreground">
                {importing ? "Importando…" : "Arrastra un video aquí"}
              </p>
              <p className="text-base">MP4 / MOV recomendado</p>
              <span className="mt-1 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white">
                Elegir archivo
              </span>
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {filtered.map((asset) => (
                <AssetCard
                  key={asset.id}
                  asset={asset}
                  onPlace={() => placeAssetOnTimeline(asset)}
                />
              ))}
              <button
                type="button"
                disabled={importing}
                onClick={() => inputRef.current?.click()}
                className="flex aspect-video flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-base text-muted hover:border-accent hover:text-accent"
              >
                <IconUpload className="h-5 w-5" />
                {importing ? "…" : "Importar"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
