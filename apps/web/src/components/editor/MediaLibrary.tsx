"use client";

import { useMemo, useRef, useState } from "react";
import {
  IconFilm,
  IconFolder,
  IconImage,
  IconMusic,
  IconSearch,
  IconUpload,
} from "@/components/icons";
import type { EditorAsset } from "@/stores/project-store";
import { getStudio, useProjectStore } from "@/stores/project-store";
import { RecordingPanel } from "@/components/editor/RecordingPanel";
import { StudioConfirmDialog } from "@/components/editor/StudioConfirmDialog";
import { StudioPromptDialog } from "@/components/editor/StudioPromptDialog";
import { useAssetDraggable } from "@/lib/drag-and-drop";

type Props = { projectId: string };

function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return "";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function KindIcon({ kind }: { kind: EditorAsset["kind"] }) {
  if (kind === "audio") return <IconMusic className="h-4 w-4 text-audio" />;
  if (kind === "image") return <IconImage className="h-4 w-4 text-muted" />;
  return <IconFilm className="h-4 w-4 text-accent" />;
}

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

function AssetRow({
  asset,
  onPlace,
  onMoveToFolder,
  folders,
}: {
  asset: EditorAsset;
  onPlace: () => void;
  onMoveToFolder: (folderId: string | null) => void;
  folders: Array<{ id: string; name: string }>;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useAssetDraggable(
    ref,
    { id: asset.id, label: asset.originalName, widthPx: 96 },
    true,
  );

  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-panel-elevated px-2 py-1.5">
      <button
        ref={ref}
        type="button"
        onDoubleClick={onPlace}
        className="flex min-w-0 flex-1 cursor-grab items-center gap-2 text-left active:cursor-grabbing"
        title={`${asset.originalName} — arrastra al timeline o doble clic`}
      >
        <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-black/40">
          {asset.kind === "image" || asset.kind === "video" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/media/${asset.id}`}
              alt=""
              className="h-full w-full object-cover"
              draggable={false}
            />
          ) : (
            <KindIcon kind={asset.kind} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-foreground">
            {asset.originalName}
          </span>
          <span className="text-base text-muted">
            {asset.kind}
            {formatDuration(asset.probe?.durationSec)
              ? ` · ${formatDuration(asset.probe?.durationSec)}`
              : ""}
          </span>
        </span>
      </button>
      {folders.length > 0 ? (
        <select
          aria-label="Mover a carpeta"
          className="max-w-[7rem] shrink-0 rounded border border-border bg-panel px-1 py-0.5 text-base text-muted"
          defaultValue=""
          onChange={(e) => {
            const v = e.target.value;
            onMoveToFolder(v === "" ? null : v === "__root__" ? null : v);
            e.target.value = "";
          }}
        >
          <option value="" disabled>
            Mover…
          </option>
          <option value="__root__">Raíz</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}

export function MediaLibrary({ projectId }: Props) {
  const assets = useProjectStore((s) => s.assets);
  const project = useProjectStore((s) => s.project);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);
  const createMediaFolder = useProjectStore((s) => s.createMediaFolder);
  const deleteMediaFolder = useProjectStore((s) => s.deleteMediaFolder);
  const moveAssetToFolder = useProjectStore((s) => s.moveAssetToFolder);
  const studio = getStudio(project);
  const lib = studio.mediaLibrary ?? { folders: [], assetFolderIds: {} };

  const [tab, setTab] = useState<"importar" | "grabar">("importar");
  const [query, setQuery] = useState("");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [folderPromptOpen, setFolderPromptOpen] = useState(false);
  const [folderDeleteOpen, setFolderDeleteOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const currentFolder = lib.folders.find((f) => f.id === folderId) ?? null;

  const filtered = useMemo(() => {
    return assets.filter((a) => {
      const assigned = lib.assetFolderIds[a.id] ?? null;
      if (folderId == null) {
        if (assigned != null) return false;
      } else if (assigned !== folderId) {
        return false;
      }
      if (!query.trim()) return true;
      return a.originalName.toLowerCase().includes(query.toLowerCase());
    });
  }, [assets, folderId, lib.assetFolderIds, query]);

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
      if (folderId) {
        moveAssetToFolder(next.id, folderId);
      }
      placeAssetOnTimeline(next);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <StudioPromptDialog
        open={folderPromptOpen}
        title="Nueva carpeta"
        label="Nombre de carpeta"
        defaultValue="Nueva carpeta"
        confirmLabel="Crear"
        onClose={() => setFolderPromptOpen(false)}
        onConfirm={(name) => {
          createMediaFolder(name);
        }}
      />
      <StudioConfirmDialog
        open={folderDeleteOpen}
        title="Eliminar carpeta"
        message={
          currentFolder
            ? `¿Eliminar la carpeta «${currentFolder.name}»? Los archivos vuelven a la raíz.`
            : "¿Eliminar esta carpeta?"
        }
        confirmLabel="Eliminar"
        danger
        onClose={() => setFolderDeleteOpen(false)}
        onConfirm={() => {
          if (!currentFolder) return;
          deleteMediaFolder(currentFolder.id);
          setFolderId(null);
        }}
      />
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Biblioteca</h2>
        <button
          type="button"
          className="rounded-md border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
          onClick={() => setFolderPromptOpen(true)}
        >
          Nueva carpeta
        </button>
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
        {currentFolder ? (
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              className="text-accent hover:underline"
              onClick={() => setFolderId(null)}
            >
              ← Raíz
            </button>
            <span className="text-muted">/</span>
            <span className="truncate text-foreground">{currentFolder.name}</span>
            <button
              type="button"
              className="ml-auto text-danger hover:underline"
              onClick={() => setFolderDeleteOpen(true)}
            >
              Eliminar
            </button>
          </div>
        ) : null}
        <div className="relative">
          <IconSearch className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar…"
            aria-label="Buscar en la biblioteca"
            className="w-full rounded-md border border-border bg-panel-elevated py-1.5 pl-7 pr-2 text-xs outline-none focus:border-accent"
          />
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
          className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-6 py-4"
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
          {folderId == null
            ? lib.folders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFolderId(f.id)}
                  className="flex w-full items-center gap-2 rounded-md border border-border bg-panel-elevated px-2 py-2 text-left text-xs hover:border-accent"
                >
                  <IconFolder className="h-4 w-4 text-muted" />
                  <span className="truncate">{f.name}</span>
                </button>
              ))
            : null}

          {filtered.length === 0 && (folderId != null || lib.folders.length === 0) ? (
            <button
              type="button"
              disabled={importing}
              onClick={() => inputRef.current?.click()}
              className={`flex min-h-[140px] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-8 text-center transition-colors ${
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
            </button>
          ) : (
            <>
              {filtered.map((asset) => (
                <AssetRow
                  key={asset.id}
                  asset={asset}
                  folders={lib.folders}
                  onPlace={() => placeAssetOnTimeline(asset)}
                  onMoveToFolder={(fid) => moveAssetToFolder(asset.id, fid)}
                />
              ))}
              <button
                type="button"
                disabled={importing}
                onClick={() => inputRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-border py-2 text-base text-muted hover:border-accent hover:text-accent"
              >
                <IconUpload className="h-4 w-4" />
                {importing ? "…" : "Importar"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
