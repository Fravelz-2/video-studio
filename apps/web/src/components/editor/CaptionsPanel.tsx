"use client";

import { createId, type Clip, type Project } from "@video-studio/core";
import { useMemo, useState } from "react";
import {
  getSelectedClip,
  useProjectStore,
} from "@/stores/project-store";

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

export function CaptionsPanel() {
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectClip = useProjectStore((s) => s.selectClip);
  const updateSelectedClipLabel = useProjectStore(
    (s) => s.updateSelectedClipLabel,
  );
  const trimSelectedClip = useProjectStore((s) => s.trimSelectedClip);
  const setProject = useProjectStore((s) => s.setProject);
  const [importError, setImportError] = useState<string | null>(null);

  const found = getSelectedClip(project, selectedClipId);
  const captionClips = useMemo(() => {
    const track = project?.tracks.find((t) => t.type === "caption");
    return track?.clips.slice().sort((a, b) => a.start - b.start) ?? [];
  }, [project]);

  const selectedCaption =
    found?.track.type === "caption" ? found.clip : null;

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
      let next = ensureCaptionTrack(project);
      const track = next.tracks.find((t) => t.type === "caption")!;
      const clips: Clip[] = cues.map((c) => ({
        id: createId(),
        assetId: project.assetIds[0] ?? createId(),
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
      next = {
        ...next,
        tracks: next.tracks.map((t) =>
          t.id === track.id ? { ...t, clips } : t,
        ),
        updatedAt: new Date().toISOString(),
      };
      setProject(next);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Subtítulos</h2>
        <p className="text-base text-muted">
          Edita cues en la pista caption o importa SRT
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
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
        {importError ? (
          <p className="text-base text-danger">{importError}</p>
        ) : null}

        {selectedCaption ? (
          <div className="space-y-2 rounded border border-border p-2">
            <p className="text-xs font-medium uppercase text-muted">
              Cue seleccionado
            </p>
            <textarea
              className="min-h-20 w-full rounded border border-border bg-panel-elevated px-2 py-1.5 text-xs"
              value={selectedCaption.label ?? ""}
              onChange={(e) => updateSelectedClipLabel(e.target.value)}
              placeholder="Texto del subtítulo"
            />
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
                    const start = Number(e.target.value);
                    if (!Number.isFinite(start)) return;
                    useProjectStore
                      .getState()
                      .trimClipById(selectedCaption.id, {
                        start: Math.max(0, start),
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
                    const d = Number(e.target.value);
                    if (!Number.isFinite(d) || d < 0.1) return;
                    trimSelectedClip({
                      out: selectedCaption.in + d,
                    });
                  }}
                />
              </label>
            </div>
          </div>
        ) : (
          <p className="text-base text-muted">
            Selecciona un cue en la timeline (pista Captions).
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
      </div>
    </div>
  );
}
