"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AutomatePanel } from "@/components/editor/AutomatePanel";
import { apiFetch } from "@/lib/api-fetch";
import { mediaApiUrl } from "@/lib/media-url";
import {
  emptyEditorProject,
  useProjectStore,
  type EditorAsset,
} from "@/stores/project-store";

type Props = { projectId: string };

async function probeBrowserMeta(
  assetId: string,
  kind: EditorAsset["kind"],
): Promise<{
  durationSec: number | null;
  width: number | null;
  height: number | null;
}> {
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

export function AutomateHomeClient({ projectId }: Props) {
  const load = useProjectStore((s) => s.load);
  const assets = useProjectStore((s) => s.assets);
  const setAssets = useProjectStore((s) => s.setAssets);
  const setPresetId = useProjectStore((s) => s.setPresetId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [musicReady, setMusicReady] = useState<boolean | null>(null);
  const [musicFile, setMusicFile] = useState<string | null>(null);
  const [whisperReady, setWhisperReady] = useState<boolean | null>(null);
  const [whisperMode, setWhisperMode] = useState<string>("local");

  useEffect(() => {
    setPresetId("talking-head-short");
  }, [setPresetId]);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      try {
        const res = await apiFetch(`/api/projects/${projectId}`, {
          signal: ac.signal,
        });
        if (!res.ok) {
          if (!ac.signal.aborted) load(emptyEditorProject(projectId), []);
          return;
        }
        const data = await res.json();
        if (ac.signal.aborted) return;
        const nextAssets: EditorAsset[] = (data.assets ?? []).map(
          (a: EditorAsset & { probeJson?: string }) => ({
            id: a.id,
            kind: a.kind,
            originalName: a.originalName,
            mimeType: a.mimeType,
            bytes: a.bytes,
            probe:
              a.probe ??
              (typeof a.probeJson === "string"
                ? JSON.parse(a.probeJson)
                : {
                    durationSec: null,
                    width: null,
                    height: null,
                    fps: null,
                    videoCodec: null,
                    audioCodec: null,
                  }),
          }),
        );
        load({ ...data.project, id: projectId }, nextAssets);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (!ac.signal.aborted) load(emptyEditorProject(projectId), []);
      }
    })();
    return () => ac.abort();
  }, [projectId, load]);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch("/api/env-status");
        if (!res.ok) {
          setMusicReady(null);
          setWhisperReady(null);
          return;
        }
        const data = (await res.json()) as {
          bedMusicReady?: boolean;
          bedMusicFile?: string | null;
          whisperReady?: boolean;
          whisperMode?: string;
        };
        setMusicReady(Boolean(data.bedMusicReady));
        setMusicFile(data.bedMusicFile ?? null);
        setWhisperReady(
          typeof data.whisperReady === "boolean" ? data.whisperReady : null,
        );
        setWhisperMode(data.whisperMode ?? "local");
      } catch {
        setMusicReady(null);
        setWhisperReady(null);
      }
    })();
  }, []);

  const onImport = useCallback(
    async (file: File) => {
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
          const meta = await probeBrowserMeta(next.id, next.kind);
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
        setAssets([next, ...current.filter((a) => a.id !== next.id)]);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : String(err));
      } finally {
        setImporting(false);
      }
    },
    [projectId, setAssets],
  );

  const latest = assets[0] ?? null;

  return (
    <div className="min-h-full bg-background text-foreground">
      <header className="border-b border-border bg-panel/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <div>
            <p className="text-base font-semibold tracking-tight">Video Studio</p>
            <p className="text-base text-muted">Automate first · local worker</p>
          </div>
          <nav className="flex items-center gap-3 text-base">
            <Link
              href={`/edit/${projectId}`}
              className="rounded-lg border border-border px-3 py-1.5 hover:border-accent"
            >
              Abrir editor
            </Link>
            <Link
              href="/photo"
              className="rounded-lg border border-border px-3 py-1.5 hover:border-accent"
            >
              Photo
            </Link>
            <Link href="/docs" className="text-accent hover:underline">
              Docs
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-6 px-6 py-8 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="space-y-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Talking Head → Short
            </h1>
            <p className="mt-1 max-w-xl text-base text-muted">
              Suelta un vídeo, elige preset y procesa. El timeline queda para el
              último 10&nbsp;% de polish.
            </p>
          </div>

          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileRef.current?.click();
              }
            }}
            onDragEnter={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void onImport(f);
            }}
            onClick={() => fileRef.current?.click()}
            className={`flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              dragging
                ? "border-accent bg-accent-soft"
                : "border-border bg-panel hover:border-accent/60"
            }`}
          >
            <p className="text-sm font-medium">
              {importing
                ? "Importando…"
                : latest
                  ? "Suelta otro archivo para reemplazar el foco"
                  : "Arrastra tu grabación aquí"}
            </p>
            <p className="mt-2 text-base text-muted">
              MP4 / MOV / WebM · o haz clic para elegir
            </p>
            {latest ? (
              <p className="mt-4 rounded-lg border border-border bg-panel-elevated px-3 py-2 font-mono text-base">
                {latest.originalName}
              </p>
            ) : null}
            <input
              ref={fileRef}
              type="file"
              accept="video/*,audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onImport(f);
                e.target.value = "";
              }}
            />
          </div>

          {importError ? (
            <p className="text-base text-danger">{importError}</p>
          ) : null}

          {whisperReady === false && whisperMode !== "off" ? (
            <div className="rounded-xl border border-danger/40 bg-panel px-4 py-3 text-base text-danger">
              Whisper no está listo — los captions fallarán. Instala{" "}
              <code className="text-foreground">
                pip install -r apps/worker/python/requirements.txt
              </code>{" "}
              y vuelve a comprobar con{" "}
              <code className="text-foreground">pnpm doctor:env</code>.
            </div>
          ) : null}

          <div className="rounded-xl border border-border bg-panel px-4 py-3 text-base text-muted">
            <p className="font-medium text-foreground">Antes de procesar</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                Segundo terminal: <code className="text-foreground">pnpm worker</code>
              </li>
              <li>
                Comprueba FFmpeg / Whisper:{" "}
                <code className="text-foreground">pnpm doctor:env</code>
                {whisperReady === true ? " · ASR listo" : null}
              </li>
              <li>
                Música bed:{" "}
                {musicReady === true
                  ? `lista${musicFile ? ` (${musicFile})` : ""}`
                  : musicReady === false
                    ? "añade un mp3/wav en storage/music/ (o desactiva el checkbox)"
                    : "opcional en storage/music/"}
              </li>
            </ul>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border bg-panel shadow-sm">
          <div className="max-h-[min(78vh,920px)] min-h-[28rem]">
            <AutomatePanel projectId={projectId} homeMode />
          </div>
        </section>
      </main>
    </div>
  );
}
