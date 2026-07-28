"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  IconChevronRight,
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
import {
  useAssetDraggable,
  useLibraryFolderDropTarget,
} from "@/lib/drag-and-drop";
import { downloadMediaAsset } from "@/lib/download-media";
import { apiFetch } from "@/lib/api-fetch";
import { libraryFileUrl, mediaApiUrl } from "@/lib/media-url";
import { formatFromMediaSize } from "@/lib/project-format";
import { openStudioContextMenu } from "@/stores/context-menu-store";

type LibraryKind = "video" | "audio" | "image";

type LibraryItem = {
  relPath: string;
  name: string;
  category: string;
  kind: LibraryKind;
  bytes: number;
  source: "local" | "r2";
};

type LibraryResponse = {
  source: "local" | "r2" | "none";
  root: string | null;
  categories: string[];
  items: LibraryItem[];
  tip?: string;
  error?: string;
};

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

async function probeMediaMeta(
  assetId: string,
  kind: EditorAsset["kind"],
): Promise<{ durationSec: number | null; width: number | null; height: number | null }> {
  if (kind === "image") {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve({
          durationSec: 5,
          width: img.naturalWidth || null,
          height: img.naturalHeight || null,
        });
      img.onerror = () =>
        resolve({ durationSec: 5, width: null, height: null });
      img.src = mediaApiUrl(assetId);
    });
  }
  if (kind !== "video" && kind !== "audio") {
    return { durationSec: null, width: null, height: null };
  }
  return new Promise((resolve) => {
    const el = document.createElement(kind === "audio" ? "audio" : "video");
    el.preload = "metadata";
    el.src = mediaApiUrl(assetId);
    const done = (v: {
      durationSec: number | null;
      width: number | null;
      height: number | null;
    }) => {
      el.removeAttribute("src");
      el.load();
      resolve(v);
    };
    el.onloadedmetadata = () => {
      const video = el as HTMLVideoElement;
      done({
        durationSec: Number.isFinite(el.duration) ? el.duration : null,
        width: kind === "video" ? video.videoWidth || null : null,
        height: kind === "video" ? video.videoHeight || null : null,
      });
    };
    el.onerror = () =>
      done({ durationSec: null, width: null, height: null });
    setTimeout(
      () => done({ durationSec: null, width: null, height: null }),
      8000,
    );
  });
}

function AssetRow({
  asset,
  onPlace,
  indented,
  folders,
  folderId,
  onMoveToFolder,
  onRemoveFromLibrary,
}: {
  asset: EditorAsset;
  onPlace: () => void;
  indented?: boolean;
  folders: Array<{ id: string; name: string }>;
  folderId: string | null;
  onMoveToFolder: (folderId: string | null) => void;
  onRemoveFromLibrary: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useAssetDraggable(
    ref,
    { id: asset.id, label: asset.originalName, widthPx: 96 },
    true,
  );

  function openMenu(e: React.MouseEvent) {
    e.stopPropagation();
    const items = [
      {
        id: "place",
        label: "Añadir a timeline",
        hint: "Coloca el medio en una pista",
        onSelect: onPlace,
      },
      {
        id: "download",
        label: "Descargar medio",
        hint: asset.originalName,
        onSelect: () => {
          void downloadMediaAsset(asset.id, asset.originalName).catch(() => {
            /* ignore */
          });
        },
      },
      ...(asset.kind === "image"
        ? [
            {
              id: "edit-image",
              label: "Editar imagen",
              hint: "/photo",
              onSelect: () => {
                void (async () => {
                  try {
                    const { openAssetInPhoto } = await import(
                      "@/lib/editor-photo-actions"
                    );
                    await openAssetInPhoto(asset.id, {
                      originalName: asset.originalName,
                      routerPush: (href) => {
                        window.location.assign(href);
                      },
                    });
                  } catch (err) {
                    useProjectStore
                      .getState()
                      .setEditorNotice(
                        err instanceof Error
                          ? err.message
                          : "No se pudo abrir la imagen en Photo",
                      );
                  }
                })();
              },
            },
          ]
        : []),
      ...(folderId != null
        ? [
            {
              id: "to-root",
              label: "Mover a raíz",
              separatorBefore: true,
              onSelect: () => onMoveToFolder(null),
            },
          ]
        : []),
      ...folders
        .filter((f) => f.id !== folderId)
        .map((f, i) => ({
          id: `move-${f.id}`,
          label: `Mover a «${f.name}»`,
          separatorBefore: folderId == null && i === 0,
          onSelect: () => onMoveToFolder(f.id),
        })),
      {
        id: "remove",
        label: "Quitar de biblioteca",
        hint: "No borra el archivo del disco",
        danger: true,
        separatorBefore: true,
        onSelect: onRemoveFromLibrary,
      },
    ];
    openStudioContextMenu(e, {
      title: asset.originalName,
      items,
    });
  }

  return (
    <div
      data-studio-context-menu="media"
      onContextMenu={openMenu}
      className={`flex items-center gap-2 rounded-md border border-border bg-panel-elevated px-2 py-1.5 ${
        indented ? "ml-5 border-l-2 border-l-accent/30" : ""
      }`}
    >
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
              src={mediaApiUrl(asset.id)}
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
    </div>
  );
}

function FolderRow({
  name,
  count,
  expanded,
  selected,
  dropHighlight,
  onToggle,
  onSelect,
  onDelete,
}: {
  name: string;
  count: number;
  expanded: boolean;
  selected: boolean;
  dropHighlight: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={`flex w-full items-center gap-1 rounded-md border px-1.5 py-1.5 text-xs transition-colors ${
        dropHighlight
          ? "border-accent bg-accent-soft ring-1 ring-accent"
          : selected
            ? "border-accent bg-accent-soft"
            : "border-border bg-panel-elevated"
      }`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={expanded ? "Contraer carpeta" : "Desplegar carpeta"}
        onClick={onToggle}
        className="rounded p-0.5 text-muted hover:bg-panel hover:text-foreground"
      >
        <IconChevronRight
          className={`h-3.5 w-3.5 transition-transform ${
            expanded ? "rotate-90" : ""
          }`}
        />
      </button>
      <button
        type="button"
        onClick={() => {
          onSelect();
          if (!expanded) onToggle();
        }}
        className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-foreground"
        title="Seleccionar carpeta (imports van aquí)"
      >
        <IconFolder
          className={`h-4 w-4 shrink-0 ${
            dropHighlight ? "text-accent" : "text-muted"
          }`}
        />
        <span className="truncate font-medium">{name}</span>
        <span className="shrink-0 text-base text-muted">
          {count} {count === 1 ? "archivo" : "archivos"}
        </span>
      </button>
      <button
        type="button"
        className="shrink-0 rounded px-1.5 py-0.5 text-base text-danger hover:bg-panel"
        onClick={onDelete}
      >
        Eliminar
      </button>
    </div>
  );
}

function FolderDropSection({
  folderId,
  getAssetFolderId,
  onMoveAsset,
  onExpand,
  children,
}: {
  folderId: string;
  getAssetFolderId: (assetId: string) => string | null;
  onMoveAsset: (assetId: string, folderId: string) => void;
  onExpand: () => void;
  children: (isOver: boolean) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { isOver } = useLibraryFolderDropTarget(ref, folderId, {
    getAssetFolderId,
    onAssetDrop: (assetId) => {
      onMoveAsset(assetId, folderId);
      onExpand();
    },
  });

  return (
    <div
      ref={ref}
      className={`space-y-1 rounded-md transition-colors ${
        isOver ? "bg-accent-soft/50 ring-1 ring-accent/60" : ""
      }`}
    >
      {children(isOver)}
    </div>
  );
}

function RootDropSection({
  getAssetFolderId,
  onMoveAssetToRoot,
  showLabel,
  children,
}: {
  getAssetFolderId: (assetId: string) => string | null;
  onMoveAssetToRoot: (assetId: string) => void;
  showLabel: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { isOver } = useLibraryFolderDropTarget(ref, null, {
    getAssetFolderId,
    onAssetDrop: onMoveAssetToRoot,
  });

  return (
    <div
      ref={ref}
      className={`space-y-1 rounded-md p-0.5 transition-colors ${
        isOver ? "bg-accent-soft/50 ring-1 ring-accent/60" : ""
      }`}
    >
      {showLabel ? (
        <div
          className={`rounded-md border border-dashed px-2 py-1.5 text-base transition-colors ${
            isOver
              ? "border-accent text-accent"
              : "border-border/60 text-muted"
          }`}
        >
          Raíz / — suelta aquí para sacar de la carpeta
        </div>
      ) : null}
      {children}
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
  const setAssets = useProjectStore((s) => s.setAssets);
  const studio = getStudio(project);
  const lib = studio.mediaLibrary ?? { folders: [], assetFolderIds: {} };

  const [tab, setTab] = useState<"importar" | "recursos" | "grabar">(
    "importar",
  );
  const [query, setQuery] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [expandedFolderIds, setExpandedFolderIds] = useState<
    Record<string, boolean>
  >({});
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [folderPromptOpen, setFolderPromptOpen] = useState(false);
  const [folderDeleteOpen, setFolderDeleteOpen] = useState(false);
  const [pendingDeleteFolderId, setPendingDeleteFolderId] = useState<
    string | null
  >(null);
  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryBusyPath, setLibraryBusyPath] = useState<string | null>(null);
  const [expandedLibCats, setExpandedLibCats] = useState<Record<string, boolean>>(
    {},
  );
  const inputRef = useRef<HTMLInputElement>(null);

  const pendingDeleteFolder =
    lib.folders.find((f) => f.id === pendingDeleteFolderId) ?? null;

  const q = query.trim().toLowerCase();

  const assetsByFolder = useMemo(() => {
    const root: EditorAsset[] = [];
    const byFolder = new Map<string, EditorAsset[]>();
    for (const f of lib.folders) byFolder.set(f.id, []);
    for (const a of assets) {
      if (q && !a.originalName.toLowerCase().includes(q)) continue;
      const assigned = lib.assetFolderIds[a.id] ?? null;
      if (assigned == null) {
        root.push(a);
        continue;
      }
      const list = byFolder.get(assigned);
      if (list) list.push(a);
      else root.push(a);
    }
    return { root, byFolder };
  }, [assets, lib.assetFolderIds, lib.folders, q]);

  const visibleFolders = useMemo(() => {
    if (!q) return lib.folders;
    return lib.folders.filter((f) => {
      if (f.name.toLowerCase().includes(q)) return true;
      return (assetsByFolder.byFolder.get(f.id) ?? []).length > 0;
    });
  }, [assetsByFolder.byFolder, lib.folders, q]);

  function isExpanded(folderId: string): boolean {
    if (q) return true;
    return Boolean(expandedFolderIds[folderId]);
  }

  function toggleFolder(folderId: string) {
    setExpandedFolderIds((prev) => ({
      ...prev,
      [folderId]: !prev[folderId],
    }));
  }

  useEffect(() => {
    if (tab !== "recursos") return;
    let cancelled = false;
    setLibraryLoading(true);
    setLibraryError(null);
    void (async () => {
      try {
        const res = await apiFetch("/api/library");
        const data = (await res.json()) as LibraryResponse;
        if (cancelled) return;
        if (!res.ok) {
          setLibraryError(data.error ?? "No se pudo cargar la biblioteca");
          setLibrary(null);
          return;
        }
        setLibrary(data);
        setExpandedLibCats((prev) => {
          const next = { ...prev };
          for (const c of data.categories) {
            if (next[c] === undefined) next[c] = true;
          }
          return next;
        });
      } catch (err) {
        if (!cancelled) {
          setLibraryError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLibraryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const libraryVisible = useMemo(() => {
    if (!library) return { categories: [] as string[], byCat: new Map<string, LibraryItem[]>() };
    const qn = query.trim().toLowerCase();
    const byCat = new Map<string, LibraryItem[]>();
    for (const item of library.items) {
      if (qn && !item.name.toLowerCase().includes(qn) && !item.relPath.toLowerCase().includes(qn)) {
        continue;
      }
      const list = byCat.get(item.category) ?? [];
      list.push(item);
      byCat.set(item.category, list);
    }
    const categories = [...byCat.keys()].sort((a, b) => a.localeCompare(b, "es"));
    return { categories, byCat };
  }, [library, query]);

  async function onImportFromLibrary(item: LibraryItem) {
    setLibraryBusyPath(item.relPath);
    setLibraryError(null);
    try {
      const res = await apiFetch("/api/library/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, relPath: item.relPath }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLibraryError(data.error ?? "No se pudo importar el recurso");
        return;
      }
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
      try {
        const meta = await probeMediaMeta(next.id, next.kind);
        next = {
          ...next,
          probe: {
            ...next.probe,
            durationSec: meta.durationSec,
            width: meta.width,
            height: meta.height,
          },
        };
      } catch {
        /* keep empty probe */
      }
      const current = useProjectStore.getState().assets;
      const store = useProjectStore.getState();
      store.setAssets([next, ...current.filter((a) => a.id !== next.id)]);
      if (
        (next.kind === "video" || next.kind === "image") &&
        next.probe.width != null &&
        next.probe.height != null
      ) {
        store.applyProjectFormat(
          formatFromMediaSize(next.probe.width, next.probe.height),
        );
      }
      placeAssetOnTimeline(next);
      setTab("importar");
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : String(err));
    } finally {
      setLibraryBusyPath(null);
    }
  }

  async function onImport(file: File) {
    setImporting(true);
    setImportError(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("projectId", projectId);
      const res = await apiFetch("/api/assets", { method: "POST", body: fd });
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
      if (
        next.probe.durationSec == null ||
        next.probe.width == null ||
        next.probe.height == null
      ) {
        const meta = await probeMediaMeta(next.id, next.kind);
        next = {
          ...next,
          probe: {
            ...next.probe,
            durationSec: meta.durationSec ?? next.probe.durationSec,
            width: meta.width ?? next.probe.width,
            height: meta.height ?? next.probe.height,
          },
        };
      }
      const current = useProjectStore.getState().assets;
      const store = useProjectStore.getState();
      store.setAssets([next, ...current.filter((a) => a.id !== next.id)]);

      // If canvas is still default landscape and media is portrait → switch to 9:16
      const proj = store.project;
      if (
        proj &&
        proj.width >= proj.height &&
        next.probe.width != null &&
        next.probe.height != null &&
        next.probe.height > next.probe.width
      ) {
        const fmt = formatFromMediaSize(next.probe.width, next.probe.height);
        store.applyProjectFormat(fmt);
      }

      if (selectedFolderId) {
        moveAssetToFolder(next.id, selectedFolderId);
        setExpandedFolderIds((prev) => ({
          ...prev,
          [selectedFolderId]: true,
        }));
      }
      placeAssetOnTimeline(next);
    } finally {
      setImporting(false);
    }
  }

  const hasAnyVisible =
    assetsByFolder.root.length > 0 ||
    visibleFolders.some(
      (f) => (assetsByFolder.byFolder.get(f.id) ?? []).length > 0,
    ) ||
    (!q && lib.folders.length > 0);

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
          pendingDeleteFolder
            ? `¿Eliminar la carpeta «${pendingDeleteFolder.name}»? Los archivos vuelven a la raíz.`
            : "¿Eliminar esta carpeta?"
        }
        confirmLabel="Eliminar"
        danger
        onClose={() => {
          setFolderDeleteOpen(false);
          setPendingDeleteFolderId(null);
        }}
        onConfirm={() => {
          if (!pendingDeleteFolderId) return;
          deleteMediaFolder(pendingDeleteFolderId);
          if (selectedFolderId === pendingDeleteFolderId) {
            setSelectedFolderId(null);
          }
          setPendingDeleteFolderId(null);
        }}
      />
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Biblioteca</h2>
        {tab === "importar" ? (
          <button
            type="button"
            className="rounded-md border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
            onClick={() => setFolderPromptOpen(true)}
          >
            Nueva carpeta
          </button>
        ) : null}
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
          Proyecto
        </button>
        <button
          type="button"
          onClick={() => setTab("recursos")}
          className={`flex-1 px-2 py-1.5 text-xs ${
            tab === "recursos"
              ? "border-b-2 border-accent text-accent"
              : "text-muted"
          }`}
        >
          Recursos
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

      {tab === "importar" || tab === "recursos" ? (
        <div className="flex flex-col gap-2 border-b border-border px-6 py-4">
          {tab === "importar" && selectedFolderId ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted">Importar en:</span>
              <span className="truncate text-foreground">
                {lib.folders.find((f) => f.id === selectedFolderId)?.name ??
                  "Carpeta"}
              </span>
              <button
                type="button"
                className="ml-auto text-accent hover:underline"
                onClick={() => setSelectedFolderId(null)}
              >
                Usar raíz
              </button>
            </div>
          ) : null}
          {tab === "recursos" && library ? (
            <p className="text-base text-muted">
              Fuente:{" "}
              <span className="text-foreground">
                {library.source === "local"
                  ? "disco local"
                  : library.source === "r2"
                    ? "Cloudflare R2"
                    : "ninguna"}
              </span>
              {library.root ? ` · ${library.root}` : null}
            </p>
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
          {importError && tab === "importar" ? (
            <p className="text-base text-danger">{importError}</p>
          ) : null}
          {libraryError && tab === "recursos" ? (
            <p className="text-base text-danger">{libraryError}</p>
          ) : null}
          {tab === "importar" ? (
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
          ) : null}
        </div>
      ) : null}

      {tab === "grabar" ? (
        <RecordingPanel projectId={projectId} />
      ) : tab === "recursos" ? (
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-6 py-4">
          {libraryLoading ? (
            <p className="text-base text-muted">Cargando recursos…</p>
          ) : null}
          {!libraryLoading && library?.tip ? (
            <p className="rounded-md border border-border bg-panel-elevated px-3 py-2 text-base text-muted">
              {library.tip}
            </p>
          ) : null}
          {!libraryLoading &&
          library &&
          libraryVisible.categories.length === 0 ? (
            <p className="text-base text-muted">
              No hay media en la biblioteca compartida.
            </p>
          ) : null}
          {libraryVisible.categories.map((cat) => {
            const children = libraryVisible.byCat.get(cat) ?? [];
            const expanded = query.trim()
              ? true
              : Boolean(expandedLibCats[cat]);
            return (
              <div key={cat} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedLibCats((prev) => ({
                      ...prev,
                      [cat]: !prev[cat],
                    }))
                  }
                  className="flex w-full items-center gap-1 rounded-md px-1 py-1 text-left text-xs hover:bg-panel-elevated"
                >
                  <IconChevronRight
                    className={`h-3.5 w-3.5 text-muted transition-transform ${
                      expanded ? "rotate-90" : ""
                    }`}
                  />
                  <IconFolder className="h-3.5 w-3.5 text-muted" />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {cat}
                  </span>
                  <span className="text-muted">{children.length}</span>
                </button>
                {expanded
                  ? children.map((item) => (
                      <div
                        key={item.relPath}
                        className="flex items-center gap-2 rounded-md py-1 pl-6 pr-1 hover:bg-panel-elevated"
                      >
                        <KindIcon kind={item.kind} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs text-foreground">
                            {item.name}
                          </p>
                          <p className="truncate font-mono text-base text-muted">
                            {(item.bytes / 1024).toFixed(0)} KB
                            {item.kind === "audio" || item.kind === "video" ? (
                              <>
                                {" · "}
                                <a
                                  href={libraryFileUrl(item.relPath)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-accent hover:underline"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  preview
                                </a>
                              </>
                            ) : null}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={libraryBusyPath === item.relPath}
                          onClick={() => void onImportFromLibrary(item)}
                          className="shrink-0 rounded border border-border px-2 py-1 text-base hover:border-accent disabled:opacity-40"
                        >
                          {libraryBusyPath === item.relPath
                            ? "…"
                            : "Importar"}
                        </button>
                      </div>
                    ))
                  : null}
              </div>
            );
          })}
        </div>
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
          {!hasAnyVisible ? (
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
              {visibleFolders.map((folder) => {
                const children = assetsByFolder.byFolder.get(folder.id) ?? [];
                const expanded = isExpanded(folder.id);
                return (
                  <FolderDropSection
                    key={folder.id}
                    folderId={folder.id}
                    getAssetFolderId={(assetId) =>
                      lib.assetFolderIds[assetId] ?? null
                    }
                    onMoveAsset={(assetId, fid) =>
                      moveAssetToFolder(assetId, fid)
                    }
                    onExpand={() => {
                      setExpandedFolderIds((prev) => ({
                        ...prev,
                        [folder.id]: true,
                      }));
                    }}
                  >
                    {(isOver) => (
                      <>
                        <FolderRow
                          name={folder.name}
                          count={children.length}
                          expanded={expanded}
                          selected={selectedFolderId === folder.id}
                          dropHighlight={isOver}
                          onToggle={() => toggleFolder(folder.id)}
                          onSelect={() => setSelectedFolderId(folder.id)}
                          onDelete={() => {
                            setPendingDeleteFolderId(folder.id);
                            setFolderDeleteOpen(true);
                          }}
                        />
                        {expanded ? (
                          children.length === 0 ? (
                            <p
                              className={`ml-5 py-1 text-base ${
                                isOver ? "text-accent" : "text-muted"
                              }`}
                            >
                              {isOver
                                ? "Suelta para mover aquí"
                                : "Vacía — importa o arrastra archivos aquí"}
                            </p>
                          ) : (
                            children.map((asset) => (
                              <AssetRow
                                key={asset.id}
                                asset={asset}
                                indented
                                folders={lib.folders}
                                folderId={folder.id}
                                onPlace={() => placeAssetOnTimeline(asset)}
                                onMoveToFolder={(fid) =>
                                  moveAssetToFolder(asset.id, fid)
                                }
                                onRemoveFromLibrary={() => {
                                  setAssets(
                                    useProjectStore
                                      .getState()
                                      .assets.filter((a) => a.id !== asset.id),
                                  );
                                  moveAssetToFolder(asset.id, null);
                                }}
                              />
                            ))
                          )
                        ) : null}
                      </>
                    )}
                  </FolderDropSection>
                );
              })}

              <RootDropSection
                getAssetFolderId={(assetId) =>
                  lib.assetFolderIds[assetId] ?? null
                }
                onMoveAssetToRoot={(assetId) =>
                  moveAssetToFolder(assetId, null)
                }
                showLabel={visibleFolders.length > 0}
              >
                {assetsByFolder.root.map((asset) => (
                  <AssetRow
                    key={asset.id}
                    asset={asset}
                    folders={lib.folders}
                    folderId={null}
                    onPlace={() => placeAssetOnTimeline(asset)}
                    onMoveToFolder={(fid) => moveAssetToFolder(asset.id, fid)}
                    onRemoveFromLibrary={() => {
                      setAssets(
                        useProjectStore
                          .getState()
                          .assets.filter((a) => a.id !== asset.id),
                      );
                      moveAssetToFolder(asset.id, null);
                    }}
                  />
                ))}
              </RootDropSection>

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
