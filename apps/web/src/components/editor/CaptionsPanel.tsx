"use client";

import {
  createId,
  TEXT_PRESETS,
  FONT_FAMILIES,
  wordsToCues,
  type CanvasElement,
  type Clip,
  type Project,
} from "@video-studio/core";
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  runAutoCaptions,
  type TranscribeLanguage,
} from "@/lib/auto-captions";
import { ProgressBar, Spinner } from "@/components/loading";
import {
  STUDIO_CATALOG_ELEMENT_DRAG,
  useCatalogElementDraggable,
  type StudioCatalogElementDragData,
} from "@/lib/drag-and-drop";
import { handleNumberArrowKey } from "@/components/editor/nudgeNumber";
import {
  getSelectedClip,
  getStudio,
  useProjectStore,
} from "@/stores/project-store";

type PanelTab = "text" | "captions";

function parseSrt(raw: string): Array<{ start: number; end: number; text: string }> {
  const blocks = raw.replace(/\r/g, "").split(/\n\n+/);
  const cues: Array<{ start: number; end: number; text: string }> = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (lines.length < 2) continue;
    const timeLine = lines.find((l) => l.includes("-->"));
    if (!timeLine) continue;
    const [a, b] = timeLine.split("-->").map((s) => s.trim());
    const start = srtTimeToSec(a);
    const end = srtTimeToSec(b);
    const text = lines.slice(lines.indexOf(timeLine) + 1).join(" ").trim();
    if (text && end > start) cues.push({ start, end, text });
  }
  return cues;
}

function srtTimeToSec(t: string): number {
  const m = t.match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  return (
    Number(m[1]) * 3600 +
    Number(m[2]) * 60 +
    Number(m[3]) +
    Number(m[4]) / 1000
  );
}

function ensureCaptionTrack(project: Project): Project {
  const existing = project.tracks.find((t) => t.type === "caption");
  if (existing) return project;
  return {
    ...project,
    tracks: [
      ...project.tracks,
      {
        id: createId(),
        type: "caption" as const,
        name: "Captions",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function cuesToCaptionClips(
  project: Project,
  cues: Array<{ start: number; end: number; text: string }>,
): Clip[] {
  const assetId = project.assetIds[0] ?? createId();
  return cues.map((c) => ({
    id: createId(),
    assetId,
    start: c.start,
    duration: Math.max(0.2, c.end - c.start),
    in: 0,
    out: Math.max(0.2, c.end - c.start),
    transform: {
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
    },
    effects: [],
    label: c.text,
  }));
}

function applyCaptionClips(project: Project, clips: Clip[]): Project {
  const next = ensureCaptionTrack(project);
  const track = next.tracks.find((t) => t.type === "caption")!;
  return {
    ...next,
    tracks: next.tracks.map((t) =>
      t.id === track.id ? { ...t, clips } : t,
    ),
    updatedAt: new Date().toISOString(),
  };
}

function TextCatalogTile({
  payload,
  title,
  onClick,
  children,
}: {
  payload: StudioCatalogElementDragData;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useCatalogElementDraggable(ref, payload, true);
  return (
    <button
      ref={ref}
      type="button"
      title={title ?? "Clic para añadir · arrastra al preview o timeline"}
      onClick={onClick}
      className="w-full cursor-grab rounded-md border border-border bg-panel-elevated px-3 py-2 text-left hover:border-accent active:cursor-grabbing"
    >
      {children}
    </button>
  );
}

export function CaptionsPanel() {
  const project = useProjectStore((s) => s.project);
  const assets = useProjectStore((s) => s.assets);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectClip = useProjectStore((s) => s.selectClip);
  const updateSelectedClipLabel = useProjectStore(
    (s) => s.updateSelectedClipLabel,
  );
  const trimSelectedClip = useProjectStore((s) => s.trimSelectedClip);
  const setProject = useProjectStore((s) => s.setProject);
  const addCanvasElement = useProjectStore((s) => s.addCanvasElement);
  const studio = getStudio(project);

  const [tab, setTab] = useState<PanelTab>("captions");
  const [importError, setImportError] = useState<string | null>(null);
  const [language, setLanguage] = useState<TranscribeLanguage>("es");
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoMsg, setAutoMsg] = useState<string | null>(null);
  const [autoProgress, setAutoProgress] = useState<number | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const found = getSelectedClip(project, selectedClipId);
  const captionClips = useMemo(() => {
    const track = project?.tracks.find((t) => t.type === "caption");
    return track?.clips.slice().sort((a, b) => a.start - b.start) ?? [];
  }, [project]);

  const selectedCaption =
    found?.track.type === "caption" ? found.clip : null;

  const mediaAsset = useMemo(
    () =>
      assets.find((a) => a.kind === "video" || a.kind === "audio") ?? null,
    [assets],
  );

  function addText(
    sample: string,
    fontSize: number,
    weight: "normal" | "medium" | "bold",
  ) {
    const el: CanvasElement = {
      id: createId(),
      type: "text",
      content: sample,
      fontSize,
      fontFamily: FONT_FAMILIES[0],
      fontWeight: weight,
      color: "#ffffff",
      x: 25,
      y: 40,
      width: 50,
      height: 12,
      rotation: 0,
      opacity: 1,
      zIndex: studio.canvasElements.length + 1,
      visible: true,
      locked: false,
      start: Math.max(0, useProjectStore.getState().playhead),
      duration: 10,
    };
    addCanvasElement(el);
  }

  function addEmptyCue() {
    if (!project) return;
    const start = Math.max(0, useProjectStore.getState().playhead);
    const duration = 2;
    const clip: Clip = {
      id: createId(),
      assetId: project.assetIds[0] ?? createId(),
      start,
      duration,
      in: 0,
      out: duration,
      transform: {
        x: 0,
        y: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
      },
      effects: [],
      label: "",
    };
    let next = ensureCaptionTrack(project);
    const track = next.tracks.find((t) => t.type === "caption")!;
    next = {
      ...next,
      tracks: next.tracks.map((t) =>
        t.id === track.id ? { ...t, clips: [...t.clips, clip] } : t,
      ),
      updatedAt: new Date().toISOString(),
    };
    setProject(next);
    selectClip(clip.id);
  }

  async function onImportSrt(file: File) {
    setImportError(null);
    if (!project) return;
    try {
      const text = await file.text();
      const cues = parseSrt(text);
      if (!cues.length) {
        setImportError("No se encontraron cues en el SRT");
        return;
      }
      setProject(applyCaptionClips(project, cuesToCaptionClips(project, cues)));
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  }

  async function onAutoCaptions() {
    if (!project || !mediaAsset) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setAutoBusy(true);
    setAutoError(null);
    setAutoMsg(null);
    setAutoProgress(null);
    try {
      const words = await runAutoCaptions({
        assetId: mediaAsset.id,
        language,
        signal: ac.signal,
        onProgress: (msg) => {
          setAutoMsg(msg);
          const match = msg.match(/(\d+)\s*%/);
          setAutoProgress(match ? Number(match[1]) : null);
        },
      });
      const cues = wordsToCues(words);
      if (!cues.length) {
        setAutoError("No se generaron cues a partir del transcript");
        return;
      }
      const current = useProjectStore.getState().project;
      if (!current) return;
      setProject(applyCaptionClips(current, cuesToCaptionClips(current, cues)));
      setAutoMsg(`${cues.length} cues generados`);
      setAutoProgress(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setAutoError(err instanceof Error ? err.message : String(err));
      setAutoMsg(null);
      setAutoProgress(null);
    } finally {
      setAutoBusy(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Texto / Subtítulos</h2>
        <p className="text-base text-muted">
          Overlays de texto o cues en la pista Captions
        </p>
      </div>

      <div className="flex border-b border-border text-base">
        {(
          [
            { id: "text" as const, label: "Texto" },
            { id: "captions" as const, label: "Subtítulos" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex-1 py-1.5 ${
              tab === t.id
                ? "border-b-2 border-accent text-accent"
                : "text-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        {tab === "text" ? (
          <div className="space-y-2">
            <p className="text-base text-muted">
              Clic o arrastra al preview / timeline (10 s)
            </p>
            {TEXT_PRESETS.map((p) => (
              <TextCatalogTile
                key={p.label}
                title={p.label}
                payload={{
                  type: STUDIO_CATALOG_ELEMENT_DRAG,
                  kind: "text",
                  content: p.sample,
                  fontSize: p.fontSize,
                  fontWeight: p.weight,
                  label: p.label,
                }}
                onClick={() => addText(p.sample, p.fontSize, p.weight)}
              >
                <span
                  className="block text-foreground"
                  style={{
                    fontSize: Math.min(22, p.fontSize / 2),
                    fontWeight:
                      p.weight === "bold"
                        ? 700
                        : p.weight === "medium"
                          ? 500
                          : 400,
                  }}
                >
                  {p.sample}
                </span>
                <span className="text-base text-muted">{p.label}</span>
              </TextCatalogTile>
            ))}
          </div>
        ) : null}

        {tab === "captions" ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={addEmptyCue}
                className="rounded border border-border px-3 py-2 text-xs hover:border-accent"
              >
                Añadir cue
              </button>
              <label className="block rounded border border-dashed border-border px-3 py-2 text-center text-xs text-muted hover:border-accent">
                Importar SRT
                <input
                  type="file"
                  accept=".srt,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onImportSrt(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            {importError ? (
              <p className="text-base text-danger">{importError}</p>
            ) : null}

            <div className="space-y-2 rounded border border-border p-2">
              <p className="text-xs font-medium uppercase text-muted">
                Subtítulos automáticos
              </p>
              <p className="text-base text-muted">
                Transcribe la voz y crea los cues en la pista Captions. La
                primera vez descarga el modelo de voz.
              </p>
              <label className="block text-base text-muted">
                Idioma
                <select
                  className="mt-0.5 w-full rounded border border-border bg-panel-elevated px-2 py-1 text-xs text-foreground"
                  value={language}
                  disabled={autoBusy}
                  onChange={(e) =>
                    setLanguage(e.target.value as TranscribeLanguage)
                  }
                >
                  <option value="es">Español</option>
                  <option value="en">English</option>
                  <option value="auto">Auto</option>
                </select>
              </label>
              <button
                type="button"
                disabled={autoBusy || !mediaAsset}
                onClick={() => void onAutoCaptions()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-accent bg-accent-soft px-3 py-2 text-xs text-accent disabled:opacity-50"
              >
                {autoBusy ? (
                  <>
                    <Spinner size="sm" />
                    Transcribiendo…
                  </>
                ) : (
                  "Generar subtítulos"
                )}
              </button>
              {!mediaAsset ? (
                <p className="text-base text-muted">
                  Añade un vídeo o audio en Medios para poder transcribir.
                </p>
              ) : null}
              {autoBusy && autoProgress != null ? (
                <ProgressBar value={autoProgress} label={autoMsg ?? undefined} />
              ) : autoMsg ? (
                <p className="text-base text-muted">{autoMsg}</p>
              ) : null}
              {autoError ? (
                <p className="text-base text-danger">{autoError}</p>
              ) : null}
            </div>

            {selectedCaption ? (
              <div className="space-y-2 rounded border border-border p-2">
                <p className="text-xs font-medium uppercase text-muted">
                  Cue seleccionado
                </p>
                <label
                  htmlFor="caption-cue-text"
                  className="block text-base text-muted"
                >
                  Texto del subtítulo
                  <textarea
                    id="caption-cue-text"
                    className="mt-0.5 min-h-20 w-full rounded border border-border bg-panel-elevated px-2 py-1.5 text-xs"
                    value={selectedCaption.label ?? ""}
                    onChange={(e) => updateSelectedClipLabel(e.target.value)}
                    placeholder="Ej.: diálogo o narración"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2 text-base text-muted">
                  <label>
                    Inicio
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      className="mt-0.5 w-full rounded border border-border bg-panel-elevated px-2 py-1"
                      value={Number(selectedCaption.start.toFixed(2))}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const start = raw ? Number(raw) : undefined;
                        if (start === undefined || !Number.isFinite(start)) return;
                        useProjectStore
                          .getState()
                          .trimClipById(selectedCaption.id, {
                            start: Math.max(0, start),
                          });
                      }}
                      onKeyDown={(e) => {
                        const next = handleNumberArrowKey(e, {
                          value: selectedCaption.start,
                          step: 0.05,
                          min: 0,
                        });
                        if (next == null) return;
                        useProjectStore
                          .getState()
                          .trimClipById(selectedCaption.id, {
                            start: next,
                          });
                      }}
                    />
                  </label>
                  <label>
                    Duración
                    <input
                      type="number"
                      step={0.05}
                      min={0.1}
                      className="mt-0.5 w-full rounded border border-border bg-panel-elevated px-2 py-1"
                      value={Number(selectedCaption.duration.toFixed(2))}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const d = raw ? Number(raw) : undefined;
                        if (d === undefined || !Number.isFinite(d) || d < 0.1) return;
                        trimSelectedClip({
                          out: selectedCaption.in + d,
                        });
                      }}
                      onKeyDown={(e) => {
                        const next = handleNumberArrowKey(e, {
                          value: selectedCaption.duration,
                          step: 0.05,
                          min: 0.1,
                        });
                        if (next == null) return;
                        trimSelectedClip({
                          out: selectedCaption.in + next,
                        });
                      }}
                    />
                  </label>
                </div>
              </div>
            ) : (
              <p className="text-base text-muted">
                Selecciona un cue en la timeline (pista Captions) o añade uno.
              </p>
            )}

            <ul className="space-y-1">
              {captionClips.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => selectClip(c.id)}
                    className={`w-full rounded border px-2 py-1.5 text-left text-xs ${
                      c.id === selectedClipId
                        ? "border-accent bg-accent-soft"
                        : "border-border hover:border-accent"
                    }`}
                  >
                    <span className="font-mono text-base text-muted">
                      {c.start.toFixed(1)}s · {c.duration.toFixed(1)}s
                    </span>
                    <span className="mt-0.5 block truncate">
                      {c.label || "(vacío)"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}
