"use client";

import { MIN_HIGHLIGHT_DURATION_SEC } from "@video-studio/core";
import { useCallback, useEffect, useState } from "react";
import { handleNumberArrowKey } from "@/components/editor/nudgeNumber";
import { Skeleton } from "@/components/loading";
import { apiFetch } from "@/lib/api-fetch";
import { exportApiUrl } from "@/lib/media-url";

type Highlight = {
  start: number;
  end: number;
  score: number;
  reason: string;
};

type Artifact = { kind: string; path: string; label: string };

type JobDetail = {
  id: string;
  status: string;
  progress: number;
  result?: {
    artifacts?: Artifact[];
    highlights?: Highlight[];
  } | null;
};

function clipDownloadLabels(artifacts: Artifact[]): Array<{
  label: string;
  file: string;
}> {
  const out: Array<{ label: string; file: string }> = [];
  for (const a of artifacts) {
    const m = /^clip-(\d+)$/.exec(a.label);
    if (m) {
      out.push({
        label: `Clip ${m[1]} · MP4`,
        file: `clip-${m[1]}.mp4`,
      });
    }
  }
  return out;
}

type Props = {
  jobId: string;
  status: string;
  onStatusChange?: () => void;
};

/**
 * Long→clips review gate + pack download links for a single job.
 * Used from Projects modal (Automate entry surfaces were removed).
 */
export function ClipJobActions({ jobId, status, onStatusChange }: Props) {
  const [job, setJob] = useState<JobDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<number, boolean> | null>(
    null,
  );
  const [edited, setEdited] = useState<Highlight[] | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch(`/api/jobs/${jobId}`);
    if (!res.ok) throw new Error(`job ${res.status}`);
    const data = (await res.json()) as { job: JobDetail };
    setJob(data.job);
    if (data.job.status === "awaiting_review" && data.job.result?.highlights) {
      setEdited(data.job.result.highlights.map((h) => ({ ...h })));
      setSelected(null);
    }
    return data.job;
  }, [jobId]);

  useEffect(() => {
    if (status !== "awaiting_review" && status !== "completed") return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await load();
        if (cancelled) return;
        setError(null);
        void next;
      } catch {
        if (!cancelled) setError("No se pudo cargar el job.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, load]);

  const highlights = edited ?? job?.result?.highlights ?? [];
  const selection =
    selected ?? Object.fromEntries(highlights.map((_, i) => [i, true]));
  const artifacts = job?.result?.artifacts ?? [];
  const clipLinks = clipDownloadLabels(artifacts);
  const showClipsZip =
    artifacts.some((a) => a.label === "clips-zip") || clipLinks.length > 0;

  async function onResume() {
    if (!highlights.length) return;
    const selectedHighlights = highlights.filter((_, i) => selection[i]);
    if (!selectedHighlights.length) {
      setError("Selecciona al menos un clip");
      return;
    }
    for (const h of selectedHighlights) {
      if (!(h.end > h.start + MIN_HIGHLIGHT_DURATION_SEC)) {
        setError(
          `Cada clip necesita fin > inicio (+${MIN_HIGHLIGHT_DURATION_SEC}s)`,
        );
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/jobs/${jobId}/resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedHighlights }),
      });
      if (!res.ok) throw new Error(await res.text());
      await load();
      onStatusChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (status !== "awaiting_review" && status !== "completed") return null;

  if (!job && !error) {
    return (
      <div
        className="mt-1.5 space-y-1.5"
        role="status"
        aria-live="polite"
        aria-label="Cargando artefactos"
      >
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  return (
    <div className="mt-1.5 space-y-1.5">
      {error ? <p className="text-base text-danger">{error}</p> : null}

      {job?.status === "awaiting_review" && !highlights.length ? (
        <p className="text-base text-danger">
          Sin highlights — transcript corto o vacío. Revisa ASR
          (`pnpm doctor:env`).
        </p>
      ) : null}

      {job?.status === "awaiting_review" && highlights.length ? (
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-muted">
            Revisar clips · marca y ajusta in/out
          </p>
          <ul className="max-h-48 space-y-1.5 overflow-y-auto">
            {highlights.map((h, i) => (
              <li
                key={`${h.start}-${h.end}-${h.score}-${h.reason}`}
                className="rounded border border-border px-2 py-1.5"
              >
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    aria-label={`Seleccionar clip (${h.start.toFixed(1)}s–${h.end.toFixed(1)}s)`}
                    checked={Boolean(selection[i])}
                    onChange={(e) =>
                      setSelected((prev) => {
                        const base =
                          prev ??
                          Object.fromEntries(
                            highlights.map((_, idx) => [idx, true]),
                          );
                        return { ...base, [i]: e.target.checked };
                      })
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-base text-muted">
                      score {h.score.toFixed(2)}
                    </p>
                    <p className="line-clamp-2 text-base">{h.reason}</p>
                  </div>
                </div>
                <div className="mt-1 grid grid-cols-2 gap-2 pl-6">
                  <label className="text-base text-muted">
                    Inicio (s)
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      value={Number(h.start.toFixed(1))}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (!raw) return;
                        const v = Number(raw);
                        if (!Number.isFinite(v)) return;
                        setEdited((prev) => {
                          const base = prev ?? highlights.map((x) => ({ ...x }));
                          const next = [...base];
                          next[i] = {
                            ...next[i],
                            start: v,
                          };
                          return next;
                        });
                      }}
                      onKeyDown={(e) => {
                        const nextVal = handleNumberArrowKey(e, {
                          value: h.start,
                          step: 0.1,
                          min: 0,
                        });
                        if (nextVal == null) return;
                        setEdited((prev) => {
                          const base = prev ?? highlights.map((x) => ({ ...x }));
                          const next = [...base];
                          next[i] = {
                            ...next[i],
                            start: nextVal,
                          };
                          return next;
                        });
                      }}
                      className="mt-0.5 w-full rounded border border-border bg-panel px-2 py-1 font-mono text-base"
                    />
                  </label>
                  <label className="text-base text-muted">
                    Fin (s)
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      value={Number(h.end.toFixed(1))}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (!raw) return;
                        const v = Number(raw);
                        if (!Number.isFinite(v)) return;
                        setEdited((prev) => {
                          const base = prev ?? highlights.map((x) => ({ ...x }));
                          const next = [...base];
                          next[i] = {
                            ...next[i],
                            end: v,
                          };
                          return next;
                        });
                      }}
                      onKeyDown={(e) => {
                        const nextVal = handleNumberArrowKey(e, {
                          value: h.end,
                          step: 0.1,
                          min: 0,
                        });
                        if (nextVal == null) return;
                        setEdited((prev) => {
                          const base = prev ?? highlights.map((x) => ({ ...x }));
                          const next = [...base];
                          next[i] = {
                            ...next[i],
                            end: nextVal,
                          };
                          return next;
                        });
                      }}
                      className="mt-0.5 w-full rounded border border-border bg-panel px-2 py-1 font-mono text-base"
                    />
                  </label>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onResume()}
            className="w-full rounded bg-accent px-2 py-1.5 text-base font-semibold text-white disabled:opacity-40"
          >
            Exportar seleccionados
          </button>
        </div>
      ) : null}

      {job?.status === "completed" ? (
        <div className="flex flex-wrap gap-2">
          {clipLinks.length === 0 ? (
            <>
              <a
                className="text-accent hover:underline"
                href={exportApiUrl(jobId, "output.mp4")}
              >
                MP4
              </a>
              <a
                className="text-accent hover:underline"
                href={exportApiUrl(jobId, "captions.srt")}
              >
                SRT
              </a>
              <a
                className="text-accent hover:underline"
                href={exportApiUrl(jobId, "cover.jpg")}
              >
                Thumb
              </a>
              <a
                className="text-accent hover:underline"
                href={exportApiUrl(jobId, "copy.json")}
              >
                Copy
              </a>
            </>
          ) : null}
          {clipLinks.map((c) => (
            <a
              key={c.file}
              className="text-accent hover:underline"
              href={exportApiUrl(jobId, c.file)}
            >
              {c.label}
            </a>
          ))}
          {showClipsZip ? (
            <a
              className="text-accent hover:underline"
              href={exportApiUrl(jobId, "clips.zip")}
            >
              Pack ZIP
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
