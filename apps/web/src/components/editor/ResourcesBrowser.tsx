"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  IconFilm,
  IconImage,
  IconPause,
  IconPlay,
  IconPlus,
  IconSparkles,
} from "@/components/icons";
import {
  EXTERNAL_RESOURCES,
  filterExternalResources,
} from "@/lib/external-resources";
import { libraryFileUrl } from "@/lib/media-url";
import { useProjectStore } from "@/stores/project-store";

export type LibraryKind = "video" | "audio" | "image";

export type LibrarySectionId = "audio" | "fondos" | "overlays" | "green";

export type LibrarySection = {
  id: LibrarySectionId;
  label: string;
  category: string;
  kinds: LibraryKind[];
};

export type LibraryItem = {
  relPath: string;
  name: string;
  category: string;
  subcategory?: string | null;
  kind: LibraryKind;
  bytes: number;
  source: "local" | "r2";
};

const SUBCATEGORY_LABELS: Record<string, string> = {
  click: "Click",
  typing_: "Typing",
  pop: "Pop",
};

function subcategoryDisplayLabel(subcategory: string): string {
  const mapped = SUBCATEGORY_LABELS[subcategory];
  if (mapped) return mapped;
  return subcategory
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Horizontal chip row with room under content for the native scrollbar. */
function ChipScroller({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto overscroll-x-contain pb-3 [scrollbar-gutter:stable]">
      <div className="flex w-max min-w-full gap-1.5 pr-1">{children}</div>
    </div>
  );
}

function useInView<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);
  return { ref, inView };
}

const AUDIO_WAVEFORM_BARS = [3, 7, 5, 9, 4, 8, 6, 10, 5, 7, 4, 8];

function AudioWaveform() {
  return (
    <div className="flex h-7 items-end gap-0.5 opacity-70" aria-hidden>
      {AUDIO_WAVEFORM_BARS.map((h, i) => (
        <span
          key={i}
          className="w-0.5 rounded-sm bg-audio"
          style={{ height: `${h * 2.2}px` }}
        />
      ))}
    </div>
  );
}

function ResourceThumb({
  item,
  isPlaying,
  onTogglePlay,
  onOpenPreview,
}: {
  item: LibraryItem;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onOpenPreview?: () => void;
}) {
  const { ref, inView } = useInView<HTMLButtonElement>();
  const url = libraryFileUrl(item.relPath);

  if (item.kind === "audio") {
    return (
      <button
        type="button"
        aria-label={isPlaying ? "Pausar" : "Previsualizar en el reproductor"}
        onClick={onTogglePlay}
        className="relative flex h-12 w-16 shrink-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border border-border bg-audio-soft/40 hover:border-accent"
      >
        <AudioWaveform />
        <span className="absolute inset-0 flex items-center justify-center bg-black/25">
          {isPlaying ? (
            <IconPause className="h-4 w-4 text-foreground drop-shadow" />
          ) : (
            <IconPlay className="h-4 w-4 text-foreground drop-shadow" />
          )}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      ref={ref}
      aria-label={`Previsualizar ${item.name}`}
      onClick={onOpenPreview}
      className="relative block h-16 w-full overflow-hidden rounded-md border border-border bg-panel-elevated text-left hover:border-accent"
    >
      {!inView ? (
        <span className="flex h-full w-full items-center justify-center text-muted">
          {item.kind === "image" ? (
            <IconImage className="h-5 w-5" />
          ) : (
            <IconFilm className="h-5 w-5" />
          )}
        </span>
      ) : item.kind === "image" ? (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          sizes="64px"
          className="object-cover"
        />
      ) : (
        <video
          src={url}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            try {
              if (Number.isFinite(v.duration) && v.duration > 0.15) {
                v.currentTime = 0.12;
              }
            } catch {
              /* seek may fail on some codecs */
            }
          }}
        />
      )}
    </button>
  );
}

type Props = {
  items: LibraryItem[];
  sections: LibrarySection[];
  query: string;
  busyPath: string | null;
  onImport: (item: LibraryItem) => void;
};

export function ResourcesBrowser({
  items,
  sections,
  query,
  busyPath,
  onImport,
}: Props) {
  const openMediaPreview = useProjectStore((s) => s.openMediaPreview);
  const mediaPreview = useProjectStore((s) => s.mediaPreview);
  const playerSource = useProjectStore((s) => s.playerSource);
  const [sectionId, setSectionId] = useState<LibrarySectionId | "enlaces" | null>(
    null,
  );
  const [subFilter, setSubFilter] = useState<string | "all">("all");

  function previewInPlayer(item: LibraryItem) {
    openMediaPreview({
      id: `library:${item.relPath}`,
      label: item.name,
      mediaKind: item.kind,
      src: libraryFileUrl(item.relPath),
    });
  }

  const activeSections = useMemo(() => {
    if (sections.length > 0) return sections;
    const present = new Set(items.map((i) => i.category));
    const defaults: LibrarySection[] = [
      {
        id: "audio",
        label: "Audio",
        category: "Efectos de Sonidos",
        kinds: ["audio"],
      },
      {
        id: "fondos",
        label: "Fondos",
        category: "Fondos",
        kinds: ["video", "image"],
      },
      {
        id: "overlays",
        label: "Overlays",
        category: "Plantillas",
        kinds: ["video", "image"],
      },
      {
        id: "green",
        label: "Pantalla verde",
        category: "Pantalla verde",
        kinds: ["video", "image"],
      },
    ];
    return defaults.filter((s) => present.has(s.category));
  }, [items, sections]);

  const showEnlaces = sectionId === "enlaces";
  const externalVisible = useMemo(
    () => filterExternalResources(EXTERNAL_RESOURCES, query),
    [query],
  );

  const activeSection = useMemo(() => {
    if (showEnlaces) return null;
    if (activeSections.length === 0) return null;
    return (
      activeSections.find((s) => s.id === sectionId) ?? activeSections[0] ?? null
    );
  }, [activeSections, sectionId, showEnlaces]);

  function selectSection(id: LibrarySectionId | "enlaces") {
    setSubFilter("all");
    setSectionId(id);
  }

  function onChipSelect(next: string | "all") {
    setSubFilter(next);
  }

  const sectionItems = useMemo(() => {
    if (!activeSection) return [] as LibraryItem[];
    const qn = query.trim().toLowerCase();
    return items.filter((item) => {
      if (item.category !== activeSection.category) return false;
      if (
        qn &&
        !item.name.toLowerCase().includes(qn) &&
        !item.relPath.toLowerCase().includes(qn)
      ) {
        return false;
      }
      return true;
    });
  }, [activeSection, items, query]);

  const subcategories = useMemo(() => {
    const counts = new Map<string, number>();
    let rootCount = 0;
    for (const item of sectionItems) {
      const sub = item.subcategory ?? null;
      if (sub) {
        counts.set(sub, (counts.get(sub) ?? 0) + 1);
      } else {
        rootCount += 1;
      }
    }
    const keys = [...counts.keys()].sort((a, b) => a.localeCompare(b, "es"));
    return { keys, counts, rootCount };
  }, [sectionItems]);

  const visibleItems = useMemo(() => {
    if (subFilter === "all") return sectionItems;
    if (subFilter === "__root__") {
      return sectionItems.filter((i) => (i.subcategory ?? null) == null);
    }
    return sectionItems.filter((i) => i.subcategory === subFilter);
  }, [sectionItems, subFilter]);

  const isAudioSection = activeSection?.id === "audio";

  if (activeSections.length === 0 && !showEnlaces) {
    // Still offer Enlaces when the media library is empty.
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <ChipScroller>
          <button
            type="button"
            aria-pressed={false}
            onClick={() => selectSection("enlaces")}
            className="shrink-0 rounded-md px-2.5 py-1.5 text-xs text-muted transition-colors hover:bg-panel-elevated hover:text-foreground"
          >
            Enlaces
            <span className="ml-1 opacity-70">{EXTERNAL_RESOURCES.length}</span>
          </button>
        </ChipScroller>
        <div className="rounded-md border border-dashed border-border px-3 py-6 text-center">
          <p className="text-sm font-medium text-foreground">
            Biblioteca compartida vacía
          </p>
          <p className="mt-1 text-base text-muted">
            Añade audio, fondos u overlays al directorio de recursos del servidor,
            o importa archivos desde la pestaña Proyecto. También puedes abrir
            herramientas externas en Enlaces.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="shrink-0 space-y-3">
        <ChipScroller>
          {activeSections.map((section) => {
            const count = items.filter(
              (i) => i.category === section.category,
            ).length;
            const active = !showEnlaces && section.id === activeSection?.id;
            return (
              <button
                key={section.id}
                type="button"
                aria-pressed={active}
                onClick={() => selectSection(section.id)}
                className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                  active
                    ? "bg-accent-soft text-accent"
                    : "text-muted hover:bg-panel-elevated hover:text-foreground"
                }`}
              >
                {section.label}
                <span className="ml-1 opacity-70">{count}</span>
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={showEnlaces}
            onClick={() => selectSection("enlaces")}
            className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs transition-colors ${
              showEnlaces
                ? "bg-accent-soft text-accent"
                : "text-muted hover:bg-panel-elevated hover:text-foreground"
            }`}
          >
            Enlaces
            <span className="ml-1 opacity-70">{EXTERNAL_RESOURCES.length}</span>
          </button>
        </ChipScroller>

        {!showEnlaces &&
        (subcategories.keys.length > 0 || subcategories.rootCount > 0) ? (
          <ChipScroller>
            <button
              type="button"
              onClick={() => onChipSelect("all")}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-base transition-colors ${
                subFilter === "all"
                  ? "border-accent text-accent"
                  : "border-border text-muted hover:text-foreground"
              }`}
            >
              Todos
              <span className="ml-1 opacity-70">{sectionItems.length}</span>
            </button>
            {subcategories.rootCount > 0 ? (
              <button
                type="button"
                onClick={() => onChipSelect("__root__")}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-base transition-colors ${
                  subFilter === "__root__"
                    ? "border-accent text-accent"
                    : "border-border text-muted hover:text-foreground"
                }`}
              >
                General
                <span className="ml-1 opacity-70">{subcategories.rootCount}</span>
              </button>
            ) : null}
            {subcategories.keys.map((key) => {
              const count = subcategories.counts.get(key) ?? 0;
              const active = subFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChipSelect(key)}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-base transition-colors ${
                    active
                      ? "border-accent text-accent"
                      : "border-border text-muted hover:text-foreground"
                  }`}
                >
                  {subcategoryDisplayLabel(key)}
                  <span className="ml-1 opacity-70">{count}</span>
                </button>
              );
            })}
          </ChipScroller>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pt-1">
        {showEnlaces ? (
          externalVisible.length === 0 ? (
            <div className="rounded-md border border-dashed border-border px-3 py-5 text-center">
              <p className="text-sm font-medium text-foreground">Sin resultados</p>
              <p className="mt-1 text-base text-muted">
                No hay enlaces que coincidan con «{query.trim()}».
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {externalVisible.map((resource) => (
                <li key={resource.id}>
                  <a
                    href={resource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-start gap-3 rounded-md border border-border px-3 py-3 transition-colors hover:border-accent hover:bg-panel-elevated"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
                      <IconSparkles className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {resource.name}
                        </span>
                        <span className="truncate font-mono text-base text-muted">
                          {resource.url.replace(/^https?:\/\//, "")}
                        </span>
                      </span>
                      <span className="mt-1 block text-base text-muted">
                        {resource.blurb}
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )
        ) : visibleItems.length === 0 ? (
          <div className="rounded-md border border-dashed border-border px-3 py-5 text-center">
            <p className="text-sm font-medium text-foreground">
              {query.trim()
                ? "Sin resultados"
                : "Nada en esta categoría"}
            </p>
            <p className="mt-1 text-base text-muted">
              {query.trim()
                ? `No hay coincidencias para «${query.trim()}». Prueba otro término o limpia la búsqueda.`
                : "Cambia de sección o subcategoría, o importa media propia en Proyecto."}
            </p>
          </div>
        ) : isAudioSection ? (
          <div className="space-y-1.5">
            {visibleItems.map((item) => {
              const isActive =
                playerSource === "media" &&
                mediaPreview?.id === `library:${item.relPath}`;
              const busy = busyPath === item.relPath;
              return (
                <div
                  key={item.relPath}
                  className="flex items-center gap-3 rounded-md px-1 py-2 hover:bg-panel-elevated"
                >
                  <ResourceThumb
                    item={item}
                    isPlaying={isActive}
                    onTogglePlay={() => previewInPlayer(item)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-foreground">
                      {item.name}
                    </p>
                    <p className="truncate font-mono text-base text-muted">
                      {formatBytes(item.bytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    aria-busy={busy}
                    aria-label={
                      busy
                        ? `Importando ${item.name}…`
                        : `Importar ${item.name}`
                    }
                    title={busy ? "Importando…" : "Importar al proyecto"}
                    onClick={() => onImport(item)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-muted hover:border-accent hover:text-accent disabled:opacity-40"
                  >
                    {busy ? (
                      <span className="text-[10px] font-medium" aria-hidden>
                        …
                      </span>
                    ) : (
                      <IconPlus className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2">
            {visibleItems.map((item) => {
              const busy = busyPath === item.relPath;
              return (
                <div
                  key={item.relPath}
                  className="group flex flex-col gap-1.5 rounded-md p-1 hover:bg-panel-elevated"
                >
                  <div className="relative">
                    <ResourceThumb
                      item={item}
                      onOpenPreview={() => previewInPlayer(item)}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      aria-busy={busy}
                      aria-label={
                        busy
                          ? `Importando ${item.name}…`
                          : `Importar ${item.name}`
                      }
                      title={busy ? "Importando…" : "Importar al proyecto"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onImport(item);
                      }}
                      className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-md border border-border bg-panel/90 text-muted opacity-90 hover:border-accent hover:text-accent disabled:opacity-40"
                    >
                      {busy ? (
                        <span className="text-[10px] font-medium" aria-hidden>
                          …
                        </span>
                      ) : (
                        <IconPlus className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="min-w-0 px-0.5">
                    <p className="truncate text-xs text-foreground">
                      {item.name}
                    </p>
                    <p className="truncate font-mono text-base text-muted">
                      {formatBytes(item.bytes)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
