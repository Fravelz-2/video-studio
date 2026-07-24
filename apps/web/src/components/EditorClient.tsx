"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  emptyEditorProject,
  useProjectStore,
} from "@/stores/project-store";

type Props = { projectId: string };

export function EditorClient({ projectId }: Props) {
  const {
    project,
    load,
    playhead,
    setPlayhead,
    selectedClipId,
    selectClip,
    splitAtPlayhead,
    deleteSelectedRipple,
    undo,
    redo,
    commit,
  } = useProjectStore();
  const [assetId, setAssetId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [colorEq, setColorEq] = useState({ brightness: 0, contrast: 1, saturation: 1 });
  const [status, setStatus] = useState("Cargando…");

  useEffect(() => {
    void (async () => {
      const res = await fetch(`/api/projects/${projectId}`);
      if (!res.ok) {
        load(emptyEditorProject(projectId));
        setStatus("Proyecto vacío");
        return;
      }
      const data = await res.json();
      load(data.project);
      setAssetId(data.assets?.[0]?.id ?? null);
      setStatus("Listo");
    })();
  }, [projectId, load]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.code === "Space") {
        e.preventDefault();
      }
      if (e.key === "s" || e.key === "S") splitAtPlayhead();
      if (e.key === "Delete" || e.key === "Backspace") deleteSelectedRipple();
      if (e.ctrlKey && e.key === "z") {
        e.preventDefault();
        undo();
      }
      if (e.ctrlKey && e.shiftKey && e.key === "Z") {
        e.preventDefault();
        redo();
      }
      if (e.ctrlKey && e.key === "s") {
        e.preventDefault();
        void save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function save() {
    if (!project) return;
    setSaving(true);
    try {
      await fetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timeline: {
            ...project,
            // stash color grade in markers label convention for P8 export later
            markers: [
              ...project.markers.filter((m) => m.label !== "__color"),
              {
                id: "color-grade",
                time: 0,
                label: "__color",
                color: JSON.stringify(colorEq),
                kind: "manual" as const,
              },
            ],
          },
        }),
      });
      setStatus("Guardado");
    } finally {
      setSaving(false);
    }
  }

  async function exportAgain() {
    await fetch("/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId,
        presetId: "silence-only",
        type: "export",
      }),
    });
    setStatus("Export encolado — mira el worker");
  }

  function addOverlayPlaceholder() {
    if (!project) return;
    const overlayTrack =
      project.tracks.find((t) => t.type === "overlay") ?? {
        id: crypto.randomUUID().slice(0, 12),
        type: "overlay" as const,
        name: "OV1",
        muted: false,
        locked: false,
        hidden: false,
        clips: [],
      };
    const tracks = project.tracks.some((t) => t.type === "overlay")
      ? project.tracks
      : [...project.tracks, overlayTrack];
    commit({
      ...project,
      tracks: tracks.map((t) =>
        t.type === "overlay"
          ? {
              ...t,
              clips: [
                ...t.clips,
                {
                  id: crypto.randomUUID().slice(0, 12),
                  assetId: assetId ?? "broll-placeholder",
                  start: playhead,
                  duration: 3,
                  in: 0,
                  out: 3,
                  transform: {
                    x: 0,
                    y: 0,
                    scaleX: 1,
                    scaleY: 1,
                    rotation: 0,
                  },
                  effects: [{ type: "opacity", value: 0.85 }],
                  label: "B-roll / overlay",
                },
              ],
            }
          : t,
      ),
    });
  }

  const clips = useMemo(
    () => project?.tracks.flatMap((t) => t.clips.map((c) => ({ ...c, trackId: t.id, trackType: t.type }))) ?? [],
    [project],
  );

  if (!project) {
    return <div className="p-8 text-muted">{status}</div>;
  }

  return (
    <main className="flex min-h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex items-center gap-4">
          <Link href={`/projects/${projectId}`} className="text-sm text-muted hover:text-accent">
            ← Proyecto
          </Link>
          <h1 className="text-sm font-medium">{project.name}</h1>
          <span className="text-xs text-muted">{status}</span>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button type="button" className="rounded border border-border px-2 py-1" onClick={() => undo()}>
            Undo
          </button>
          <button type="button" className="rounded border border-border px-2 py-1" onClick={() => redo()}>
            Redo
          </button>
          <button type="button" className="rounded border border-border px-2 py-1" onClick={() => splitAtPlayhead()}>
            Split (S)
          </button>
          <button type="button" className="rounded border border-border px-2 py-1" onClick={() => deleteSelectedRipple()}>
            Ripple del
          </button>
          <button type="button" className="rounded border border-border px-2 py-1" onClick={() => addOverlayPlaceholder()}>
            + Overlay/B-roll
          </button>
          <button
            type="button"
            className="rounded bg-accent px-2 py-1 text-background"
            disabled={saving}
            onClick={() => void save()}
          >
            Guardar
          </button>
          <button type="button" className="rounded border border-border px-2 py-1" onClick={() => void exportAgain()}>
            Export
          </button>
        </div>
      </header>

      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[220px_1fr_280px]">
        <aside className="border-r border-border bg-panel p-4 text-sm">
          <p className="mb-2 text-xs uppercase text-muted">Media bin</p>
          {assetId ? (
            <a className="text-accent" href={`/api/media/${assetId}`}>
              Source asset
            </a>
          ) : (
            <p className="text-muted">Sin asset</p>
          )}
          <p className="mt-4 text-xs text-muted">
            Markers: {project.markers.filter((m) => m.label !== "__color").length}
          </p>
        </aside>

        <section className="flex flex-col">
          <div className="flex flex-1 items-center justify-center bg-background p-4">
            {assetId ? (
              <video
                className="max-h-[420px] w-full max-w-3xl bg-black"
                src={`/api/media/${assetId}`}
                controls
                onTimeUpdate={(e) => setPlayhead(e.currentTarget.currentTime)}
              />
            ) : (
              <p className="text-muted">Preview</p>
            )}
          </div>
          <div className="border-t border-border bg-panel p-4">
            <p className="mb-2 text-xs text-muted">
              Timeline · playhead {playhead.toFixed(2)}s
            </p>
            <div className="space-y-2">
              {project.tracks.map((track) => (
                <div key={track.id} className="flex gap-2">
                  <span className="w-12 shrink-0 font-mono text-[10px] text-muted">
                    {track.name}
                  </span>
                  <div className="relative h-10 flex-1 overflow-hidden rounded bg-background">
                    {track.clips.map((clip) => (
                      <button
                        key={clip.id}
                        type="button"
                        onClick={() => selectClip(clip.id)}
                        className={`absolute top-1 h-8 rounded px-1 text-left text-[10px] ${
                          selectedClipId === clip.id
                            ? "bg-accent text-background"
                            : "bg-accent-soft text-foreground"
                        }`}
                        style={{
                          left: `${Math.min(95, clip.start * 8)}px`,
                          width: `${Math.max(24, clip.duration * 8)}px`,
                        }}
                        title={clip.label ?? clip.id}
                      >
                        {clip.label ?? clip.id.slice(0, 6)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-muted">
              Clips: {clips.length}. Atajos: S split, Del ripple, Ctrl+Z undo.
            </p>
          </div>
        </section>

        <aside className="space-y-4 border-l border-border bg-panel p-4 text-sm">
          <div>
            <p className="mb-2 text-xs uppercase text-muted">Inspector / Color</p>
            <label className="block text-xs text-muted">
              Brightness {colorEq.brightness}
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={colorEq.brightness}
                onChange={(e) =>
                  setColorEq((c) => ({
                    ...c,
                    brightness: Number(e.target.value),
                  }))
                }
                className="w-full"
              />
            </label>
            <label className="mt-2 block text-xs text-muted">
              Contrast {colorEq.contrast}
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={colorEq.contrast}
                onChange={(e) =>
                  setColorEq((c) => ({
                    ...c,
                    contrast: Number(e.target.value),
                  }))
                }
                className="w-full"
              />
            </label>
            <label className="mt-2 block text-xs text-muted">
              Saturation {colorEq.saturation}
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={colorEq.saturation}
                onChange={(e) =>
                  setColorEq((c) => ({
                    ...c,
                    saturation: Number(e.target.value),
                  }))
                }
                className="w-full"
              />
            </label>
          </div>
          <div>
            <p className="mb-2 text-xs uppercase text-muted">AI panel</p>
            <p className="text-xs text-muted">
              B-roll: usa “+ Overlay/B-roll” en el playhead. Highlights vienen
              del preset Podcast/Long.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
