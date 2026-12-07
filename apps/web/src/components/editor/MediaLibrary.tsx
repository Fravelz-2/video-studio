"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import NextImage from "next/image";
import { useRouter } from "next/navigation";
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
import {
  ResourcesBrowser,
  type LibraryItem,
  type LibrarySection,
} from "@/components/editor/ResourcesBrowser";
import { StudioConfirmDialog } from "@/components/editor/StudioConfirmDialog";
import { StudioPromptDialog } from "@/components/editor/StudioPromptDialog";
import { SkeletonGrid, Spinner } from "@/components/loading";
import {
  useAssetDraggable,
  useLibraryFolderDropTarget,
} from "@/lib/drag-and-drop";
import { downloadMediaAsset } from "@/lib/download-media";
import { apiFetch } from "@/lib/api-fetch";
import { mediaApiUrl } from "@/lib/media-url";
import { formatFromMediaSize } from "@/lib/project-format";
import { ensureProjectPersisted } from "@/lib/projects/ensure-persisted";
import { uploadProjectAsset } from "@/lib/upload-asset";
import { openStudioContextMenu } from "@/stores/context-menu-store";

type LibraryResponse = {
  source: "local" | "r2" | "none";
  root: string | null;
  categories: string[];
  sections?: LibrarySection[];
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
        id: "preview",
        label: "Previsualizar",
        hint: "Ver en el reproductor",
        onSelect: () => {
          useProjectStore.getState().openMediaPreview({
            id: `asset:${asset.id}`,
            label: asset.originalName,
            mediaKind: asset.kind,
            src: mediaApiUrl(asset.id),
          });
        },
      },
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
      ...folders.flatMap((f, i, arr) => {
        if (f.id === folderId) return [];
        const visibleIndex = arr
          .slice(0, i)
          .filter((folder) => folder.id !== folderId).length;
        return [
          {
            id: `move-${f.id}`,
            label: `Mover a «${f.name}»`,
            separatorBefore: folderId == null && visibleIndex === 0,
            onSelect: () => onMoveToFolder(f.id),
          },
        ];
      }),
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
        onClick={() => {
          useProjectStore.getState().openMediaPreview({
            id: `asset:${asset.id}`,
            label: asset.originalName,
            mediaKind: asset.kind,
            src: mediaApiUrl(asset.id),
          });
        }}
        onDoubleClick={onPlace}
        className="flex min-w-0 flex-1 cursor-grab items-center gap-2 text-left active:cursor-grabbing"
        title={`${asset.originalName} — clic: preview · doble clic: timeline · arrastra`}
        aria-label={`Previsualizar ${asset.originalName}`}
      >
        <span className="relative flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-black/40">
          {asset.kind === "image" ? (
            <NextImage
              src={mediaApiUrl(asset.id)}
              alt=""
              fill
              unoptimized
              className="object-cover"
              draggable={false}
            />
          ) : asset.kind === "video" ? (
            <video
              src={`${mediaApiUrl(asset.id)}#t=0.1`}
              muted
              playsInline
              preload="metadata"
              aria-hidden
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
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
        aria-label={
          expanded
            ? `Contraer carpeta ${name}`
            : `Desplegar carpeta ${name}`
        }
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
  const router = useRouter();
  const assets = useProjectStore((s) => s.assets);
  const project = useProjectStore((s) => s.project);
  const placeAssetOnTimeline = useProjectStore((s) => s.placeAssetOnTimeline);
  const createMediaFolder = useProjectStore((s) => s.createMediaFolder);
  const deleteMediaFolder = useProjectStore((s) => s.deleteMediaFolder);
  const moveAssetToFolder = useProjectStore((s) => s.moveAssetToFolder);
  const setAssets = useProjectStore((s) => s.setAssets);
  const studio = getStudio(project);
  const lib = studio.mediaLibrary ?? { folders: [], assetFolderIds: {} };

  async function resolveProjectId(): Promise<string | null> {
    const id = await ensureProjectPersisted();
    if (!id) return null;
    if (id !== projectId) {
      router.replace(`/edit/${id}`);
    }
    return id;
  }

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
  const [libraryReloadKey, setLibraryReloadKey] = useState(0);
  const [libraryBusyPath, setLibraryBusyPath] = useState<string | null>(null);
  const [mediaBackend, setMediaBackend] = useState<"local" | "r2">("local");
  const inputRef = useRef<HTMLInputElement>(null);
  /** Skip re-fetch when switching away from Recursos and back (same reload key). */
  const libraryFetchedForKey = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch("/api/env-status");
        if (!res.ok || cancelled) return;
        const env = (await res.json()) as { mediaBackend?: string };
        if (cancelled) return;
        if (env.mediaBackend === "r2") setMediaBackend("r2");
      } catch {
        /* keep local */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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
    if (libraryFetchedForKey.current === libraryReloadKey) return;
    let cancelled = false;
    const controller = new AbortController();
    const forceRefresh = libraryReloadKey > 0;
    void (async () => {
      setLibraryLoading(true);
      setLibraryError(null);
      try {
        const qs = forceRefresh ? "?refresh=1" : "";
        const res = await apiFetch(`/api/library${qs}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as LibraryResponse;
        if (cancelled) return;
        if (!res.ok) {
          setLibraryError(data.error ?? "No se pudo cargar la biblioteca");
          setLibrary(null);
          return;
        }
        setLibrary(data);
        libraryFetchedForKey.current = libraryReloadKey;
      } catch (err) {
        if (cancelled) return;
        setLibraryError(err instanceof Error ? err.message : String(err));
      } finally {
        setLibraryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [tab, libraryReloadKey]);

  async function onImportFromLibrary(item: LibraryItem) {
    setLibraryBusyPath(item.relPath);
    setLibraryError(null);
    try {
      const resolvedId = await resolveProjectId();
      if (!resolvedId) {
        setLibraryError("No hay proyecto cargado");
        return;
      }
      const res = await apiFetch("/api/library/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: resolvedId, relPath: item.relPath }),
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

  async function onImportFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList).filter((f) => f instanceof File);
    if (files.length === 0) return;

    setImporting(true);
    setImportError(null);
    const errors: string[] = [];
    try {
      const resolvedId = await resolveProjectId();
      if (!resolvedId) {
        setImportError("No hay proyecto cargado");
        return;
      }

      for (const file of files) {
        try {
          const dataAsset = await uploadProjectAsset({
            file,
            projectId: resolvedId,
            mediaBackend,
          });
          let next: EditorAsset = {
            id: dataAsset.id,
            kind: dataAsset.kind,
            originalName: dataAsset.originalName,
            mimeType: dataAsset.mimeType,
            bytes: dataAsset.bytes,
            probe: dataAsset.probe ?? {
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
        } catch (err) {
          errors.push(
            `${file.name}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      if (errors.length > 0) {
        setImportError(
          errors.length === files.length
            ? errors.join(" · ")
            : `Algunos archivos fallaron: ${errors.join(" · ")}`,
        );
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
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

      <div
        className="flex border-b border-border"
        role="tablist"
        aria-label="Secciones de la biblioteca"
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          const order = ["importar", "recursos", "grabar"] as const;
          const idx = order.indexOf(tab);
          if (idx < 0) return;
          e.preventDefault();
          const next =
            e.key === "ArrowRight"
              ? order[(idx + 1) % order.length]!
              : order[(idx - 1 + order.length) % order.length]!;
          setTab(next);
          requestAnimationFrame(() => {
            (
              (e.currentTarget as HTMLElement).querySelector(
                `[role="tab"][aria-selected="true"]`,
              ) as HTMLElement | null
            )?.focus();
          });
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "importar"}
          tabIndex={tab === "importar" ? 0 : -1}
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
          role="tab"
          aria-selected={tab === "recursos"}
          tabIndex={tab === "recursos" ? 0 : -1}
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
          role="tab"
          aria-selected={tab === "grabar"}
          tabIndex={tab === "grabar" ? 0 : -1}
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
          {libraryError && tab === "recursos" && library ? (
            <p className="text-base text-danger">{libraryError}</p>
          ) : null}
          {tab === "importar" ? (
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="video/*,audio/*,image/*"
              className="hidden"
              onChange={(e) => {
                const list = e.target.files;
                if (list?.length) void onImportFiles(list);
                e.target.value = "";
              }}
            />
          ) : null}
        </div>
      ) : null}

      {tab === "grabar" ? (
        <RecordingPanel projectId={projectId} />
      ) : tab === "recursos" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-6 py-4">
          {libraryLoading ? (
            <SkeletonGrid count={6} />
          ) : null}
          {!libraryLoading && libraryError && !library ? (
            <div className="rounded-md border border-danger/40 bg-danger/5 px-3 py-3">
              <p className="text-base text-danger">{libraryError}</p>
              <button
                type="button"
                className="mt-2 rounded-md border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                onClick={() => setLibraryReloadKey((k) => k + 1)}
              >
                Reintentar
              </button>
            </div>
          ) : null}
          {!libraryLoading && library?.tip ? (
            <p className="rounded-md border border-border bg-panel-elevated px-3 py-2 text-base text-muted">
              {library.tip}
            </p>
          ) : null}
          {!libraryLoading ? (
            <ResourcesBrowser
              items={library?.items ?? []}
              sections={library?.sections ?? []}
              query={query}
              busyPath={libraryBusyPath}
              onImport={(item) => void onImportFromLibrary(item)}
            />
          ) : null}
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
            const list = e.dataTransfer.files;
            if (list?.length) void onImportFiles(list);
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
              <p className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                {importing ? (
                  <>
                    <Spinner size="sm" />
                    Importando…
                  </>
                ) : (
                  "Arrastra media aquí"
                )}
              </p>
              <p className="text-base">
                Video, audio o imagen · varios a la vez · o haz clic para elegir
              </p>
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
                {importing ? (
                  <>
                    <Spinner size="sm" />
                    Importando…
                  </>
                ) : (
                  <>
                    <IconUpload className="h-4 w-4" />
                    Importar
                  </>
                )}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
