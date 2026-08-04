"use client";

import { useCallback, useEffect, useState } from "react";
import { PosterFramePicker } from "@/components/editor/PosterFramePicker";
import { IconChevronDown, IconChevronUp, IconImage } from "@/components/icons";
import { apiFetch } from "@/lib/api-fetch";
import { captureEditorStill } from "@/lib/editor-photo-actions";
import { useProjectStore } from "@/stores/project-store";

type Props = {
  projectId: string;
};

function posterSrcUrl(projectId: string, bust: number) {
  return `/api/projects/${projectId}/poster?v=${bust}`;
}

export function ThumbnailAsideBlock({ projectId }: Props) {
  const playhead = useProjectStore((s) => s.playhead);
  const project = useProjectStore((s) => s.project);
  const [bust, setBust] = useState(() => Date.now());
  const [hasPoster, setHasPoster] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [busy, setBusy] = useState<"playhead" | "source" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [atSec, setAtSec] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  const aspect =
    project && project.height > project.width * 1.1
      ? "portrait"
      : project && project.width > project.height * 1.1
        ? "landscape"
        : "square";

  const refreshPoster = useCallback(() => {
    setImgFailed(false);
    setHasPoster(true);
    setBust(Date.now());
  }, []);

  useEffect(() => {
    refreshPoster();
  }, [refreshPoster, projectId]);

  async function usePlayheadFrame() {
    setBusy("playhead");
    setError(null);
    try {
      const blob = await captureEditorStill();
      const form = new FormData();
      form.set("file", blob, "cover.jpg");
      form.set("atSec", String(playhead));
      const res = await apiFetch(`/api/projects/${projectId}/poster`, {
        method: "PUT",
        body: form,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      setHasPoster(true);
      setImgFailed(false);
      setBust(Date.now());
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo capturar el frame",
      );
    } finally {
      setBusy(null);
    }
  }

  async function useSourceFrame() {
    if (atSec == null) return;
    setBusy("source");
    setError(null);
    try {
      const res = await apiFetch(`/api/projects/${projectId}/poster`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ atSec }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? `HTTP ${res.status}`);
      }
      setHasPoster(true);
      setImgFailed(false);
      setBust(Date.now());
      setSourceOpen(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo guardar la portada",
      );
    } finally {
      setBusy(null);
    }
  }

  const posterSrc =
    hasPoster && !imgFailed ? posterSrcUrl(projectId, bust) : null;

  const ratioClass =
    aspect === "portrait"
      ? "aspect-[9/16]"
      : aspect === "landscape"
        ? "aspect-video"
        : "aspect-square";

  return (
    <section
      className="mt-2 shrink-0 border-t border-border pt-2"
      aria-label="Miniatura del proyecto"
    >
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="mb-2 flex w-full items-center justify-between gap-2 text-left"
        aria-expanded={!collapsed}
      >
        <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
          <IconImage className="h-3.5 w-3.5" aria-hidden />
          Miniatura
        </span>
        {collapsed ? (
          <IconChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden />
        ) : (
          <IconChevronUp className="h-3.5 w-3.5 text-muted" aria-hidden />
        )}
      </button>

      {!collapsed ? (
        <div className="space-y-2">
          <div
            className={`relative mx-auto w-full max-w-[120px] overflow-hidden rounded-md border border-border bg-black ${ratioClass}`}
          >
            {posterSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={posterSrc}
                src={posterSrc}
                alt="Miniatura del proyecto"
                className="h-full w-full object-cover"
                onError={() => {
                  setImgFailed(true);
                  setHasPoster(false);
                }}
                onLoad={() => setHasPoster(true)}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center px-2 text-center">
                <span className="text-[10px] uppercase tracking-wider text-muted">
                  Sin preview
                </span>
              </div>
            )}
          </div>

          {error ? (
            <p className="text-[11px] text-danger" role="alert">
              {error}
            </p>
          ) : (
            <p className="text-[11px] text-muted">
              Usa el frame del preview o elige uno del vídeo fuente.
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              disabled={busy != null}
              aria-busy={busy === "playhead"}
              onClick={() => void usePlayheadFrame()}
              className="rounded-md bg-accent px-2.5 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {busy === "playhead"
                ? "Capturando…"
                : `Usar playhead (${playhead.toFixed(1)}s)`}
            </button>
            <button
              type="button"
              disabled={busy != null}
              aria-expanded={sourceOpen}
              onClick={() => setSourceOpen((o) => !o)}
              className="rounded-md border border-border px-2.5 py-1.5 text-xs text-muted hover:bg-panel-elevated hover:text-foreground disabled:opacity-50"
            >
              {sourceOpen ? "Cerrar frame fuente" : "Elegir frame fuente…"}
            </button>
          </div>

          {sourceOpen ? (
            <div className="space-y-2 rounded-md border border-border p-2">
              <PosterFramePicker
                projectId={projectId}
                value={atSec}
                onChange={setAtSec}
                hideLabel
              />
              <button
                type="button"
                disabled={busy != null || atSec == null}
                aria-busy={busy === "source"}
                onClick={() => void useSourceFrame()}
                className="w-full rounded-md bg-accent px-2.5 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {busy === "source" ? "Guardando…" : "Usar este frame"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
