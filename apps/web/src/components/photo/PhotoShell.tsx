"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  PHOTO_PRESETS,
  gradeFilterCss,
  outputSizeForPreset,
  type PhotoPresetId,
} from "@video-studio/core";
import { handleNumberArrowKey } from "@/components/editor/nudgeNumber";
import { downloadBlob } from "@/lib/openvid/draw-frame";
import { consumePhotoHandoff } from "@/lib/photo-handoff";
import { resolvePhotoCrop } from "@/lib/photo-render";
import { apiFetch } from "@/lib/api-fetch";
import { usePhotoStore } from "@/stores/photo-store";

function PhotoPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseBlobUrl = usePhotoStore((s) => s.baseBlobUrl);
  const naturalW = usePhotoStore((s) => s.naturalW);
  const naturalH = usePhotoStore((s) => s.naturalH);
  const presetId = usePhotoStore((s) => s.presetId);
  const projectWidth = usePhotoStore((s) => s.projectWidth);
  const projectHeight = usePhotoStore((s) => s.projectHeight);
  const customWidth = usePhotoStore((s) => s.customWidth);
  const customHeight = usePhotoStore((s) => s.customHeight);
  const zoom = usePhotoStore((s) => s.zoom);
  const panX = usePhotoStore((s) => s.panX);
  const panY = usePhotoStore((s) => s.panY);
  const grade = usePhotoStore((s) => s.grade);
  const texts = usePhotoStore((s) => s.texts);

  const size = useMemo(
    () =>
      outputSizeForPreset(
        presetId,
        projectWidth && projectHeight
          ? { width: projectWidth, height: projectHeight }
          : null,
        { width: customWidth, height: customHeight },
      ),
    [
      presetId,
      projectWidth,
      projectHeight,
      customWidth,
      customHeight,
    ],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !baseBlobUrl) return;
    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.src = baseBlobUrl;
    void img.decode().then(() => {
      if (cancelled) return;
      const nw = naturalW || img.naturalWidth;
      const nh = naturalH || img.naturalHeight;
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, size.width, size.height);
      const crop = resolvePhotoCrop({
        naturalW: nw,
        naturalH: nh,
        outW: size.width,
        outH: size.height,
        zoom,
        panX,
        panY,
      });
      ctx.save();
      ctx.filter = gradeFilterCss(grade);
      ctx.drawImage(
        img,
        crop.x * nw,
        crop.y * nh,
        crop.w * nw,
        crop.h * nh,
        0,
        0,
        size.width,
        size.height,
      );
      ctx.restore();
      for (const t of texts) {
        if (!t.text.trim()) continue;
        ctx.save();
        ctx.fillStyle = t.color || "#fff";
        ctx.font = `${t.fontWeight || 700} ${t.fontSize}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0,0,0,0.55)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.fillText(
          t.text,
          t.x * size.width,
          t.y * size.height,
          size.width * 0.92,
        );
        ctx.restore();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    baseBlobUrl,
    naturalW,
    naturalH,
    size.width,
    size.height,
    zoom,
    panX,
    panY,
    grade,
    texts,
  ]);

  if (!baseBlobUrl) {
    return (
      <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-panel/40 px-4 text-center">
        <p className="text-sm font-medium text-foreground">Sin imagen</p>
        <p className="max-w-xs text-sm text-muted">
          Sube una imagen con el botón de la barra lateral, o ábrela desde el
          editor (fotograma o asset).
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-[280px] items-center justify-center overflow-auto rounded-lg bg-black/40 p-4">
      <canvas
        ref={canvasRef}
        className="max-h-[min(70vh,720px)] max-w-full object-contain shadow-lg"
        style={{ aspectRatio: `${size.width} / ${size.height}` }}
      />
    </div>
  );
}

export function PhotoShell() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [hydrating, setHydrating] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mobileTab, setMobileTab] = useState<"origen" | "canvas" | "ajustes">(
    "canvas",
  );

  const baseBlobUrl = usePhotoStore((s) => s.baseBlobUrl);
  const projectId = usePhotoStore((s) => s.projectId);
  const projectName = usePhotoStore((s) => s.projectName);
  const presetId = usePhotoStore((s) => s.presetId);
  const customWidth = usePhotoStore((s) => s.customWidth);
  const customHeight = usePhotoStore((s) => s.customHeight);
  const zoom = usePhotoStore((s) => s.zoom);
  const panX = usePhotoStore((s) => s.panX);
  const panY = usePhotoStore((s) => s.panY);
  const grade = usePhotoStore((s) => s.grade);
  const texts = usePhotoStore((s) => s.texts);
  const selectedTextId = usePhotoStore((s) => s.selectedTextId);
  const error = usePhotoStore((s) => s.error);
  const statusMessage = usePhotoStore((s) => s.statusMessage);
  const loadFromFile = usePhotoStore((s) => s.loadFromFile);
  const loadFromBlob = usePhotoStore((s) => s.loadFromBlob);
  const setPresetId = usePhotoStore((s) => s.setPresetId);
  const setCustomSize = usePhotoStore((s) => s.setCustomSize);
  const setZoom = usePhotoStore((s) => s.setZoom);
  const setPan = usePhotoStore((s) => s.setPan);
  const setGrade = usePhotoStore((s) => s.setGrade);
  const addText = usePhotoStore((s) => s.addText);
  const updateText = usePhotoStore((s) => s.updateText);
  const removeText = usePhotoStore((s) => s.removeText);
  const selectText = usePhotoStore((s) => s.selectText);
  const exportBlob = usePhotoStore((s) => s.exportBlob);
  const setError = usePhotoStore((s) => s.setError);
  const setStatus = usePhotoStore((s) => s.setStatus);

  const selectedText = texts.find((t) => t.id === selectedTextId) ?? null;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const handoff = await consumePhotoHandoff();
        if (cancelled || !handoff) return;
        await loadFromBlob(handoff.blob, handoff);
        setStatus(
          handoff.source === "editor_frame"
            ? "Fotograma cargado · formato del proyecto"
            : handoff.source === "asset"
              ? "Imagen cargada · formato del proyecto"
              : "Imagen cargada",
        );
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Error al cargar handoff",
          );
        }
      } finally {
        if (!cancelled) setHydrating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadFromBlob, setError, setStatus]);

  async function onDownload(mime: "image/jpeg" | "image/png") {
    try {
      setError(null);
      const blob = await exportBlob(mime);
      const ext = mime === "image/png" ? "png" : "jpg";
      downloadBlob(blob, `still-${presetId}.${ext}`);
      setStatus(`Descargado .${ext}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al exportar");
    }
  }

  async function onSaveAsset() {
    if (!projectId) {
      setError("Abre Photo desde un proyecto para guardar en la biblioteca");
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const blob = await exportBlob("image/jpeg");
      const fd = new FormData();
      fd.append(
        "file",
        new File([blob], `still-${presetId}.jpg`, { type: "image/jpeg" }),
      );
      fd.append("projectId", projectId);
      const res = await apiFetch("/api/assets", { method: "POST", body: fd });
      if (!res.ok) throw new Error("No se pudo guardar el asset");
      setStatus("Guardado en la biblioteca del proyecto");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex min-h-14 shrink-0 items-center gap-4 px-5 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight hover:text-accent"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo.svg"
              alt=""
              width={22}
              height={22}
              className="h-[22px] w-[22px] rounded-[5px]"
              draggable={false}
            />
            Video Studio
          </Link>
          <span className="text-xs text-muted">Photo</span>
        </div>
        <div className="text-center text-xs">
          <div className="font-medium">
            {projectName?.trim() || "Still Studio"}
          </div>
          <div className="text-muted">
            {hydrating ? "Cargando…" : statusMessage || "Miniaturas y stills"}
          </div>
        </div>
        <div className="flex flex-1 items-center justify-end gap-2">
          {projectId ? (
            <Link
              href={`/edit/${projectId}`}
              className="rounded-md px-3 py-1.5 text-xs text-muted hover:bg-panel-elevated hover:text-foreground"
            >
              Volver al editor
            </Link>
          ) : null}
          <Link
            href="/photo"
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white"
          >
            Photo
          </Link>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-[280px_1fr_280px]">
        <aside
          className={`min-h-0 flex-col gap-3 overflow-auto rounded-lg border border-border bg-panel p-3 text-sm ${
            mobileTab === "origen" ? "flex" : "hidden"
          } lg:flex`}
        >
          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
              Origen
            </h2>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void loadFromFile(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full rounded-md border border-dashed border-border px-3 py-6 text-muted hover:border-accent hover:text-accent"
            >
              Subir imagen
            </button>
          </section>

          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
              Ratio / tamaño
            </h2>
            <div className="flex flex-col gap-1">
              {PHOTO_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPresetId(p.id as PhotoPresetId)}
                  className={`rounded px-2 py-1.5 text-left text-xs hover:bg-panel-elevated ${
                    presetId === p.id
                      ? "bg-accent-soft text-accent"
                      : "text-foreground"
                  }`}
                >
                  {p.label}
                  {p.width && p.height ? (
                    <span className="ml-1 text-muted">
                      {p.width}×{p.height}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            {presetId === "custom" ? (
              <div className="mt-2 flex gap-2">
                <label className="flex flex-1 flex-col gap-0.5 text-base text-muted">
                  Ancho
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={customWidth}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (!raw) return;
                      const w = Number(raw);
                      if (!Number.isFinite(w)) return;
                      setCustomSize(w, customHeight);
                    }}
                    onKeyDown={(e) => {
                      const next = handleNumberArrowKey(e, {
                        value: customWidth,
                        step: 1,
                        min: 1,
                      });
                      if (next == null) return;
                      setCustomSize(next, customHeight);
                    }}
                    className="rounded border border-border bg-background px-2 py-1 text-xs text-foreground"
                  />
                </label>
                <label className="flex flex-1 flex-col gap-0.5 text-base text-muted">
                  Alto
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={customHeight}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (!raw) return;
                      const h = Number(raw);
                      if (!Number.isFinite(h)) return;
                      setCustomSize(customWidth, h);
                    }}
                    onKeyDown={(e) => {
                      const next = handleNumberArrowKey(e, {
                        value: customHeight,
                        step: 1,
                        min: 1,
                      });
                      if (next == null) return;
                      setCustomSize(customWidth, next);
                    }}
                    className="rounded border border-border bg-background px-2 py-1 text-xs text-foreground"
                  />
                </label>
              </div>
            ) : null}
          </section>

          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
              Recorte
            </h2>
            <label className="flex flex-col gap-1 text-base text-muted">
              Zoom {zoom.toFixed(2)}×
              <input
                type="range"
                min={1}
                max={4}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
              />
            </label>
            <label className="mt-2 flex flex-col gap-1 text-base text-muted">
              Pan X
              <input
                type="range"
                min={-1}
                max={1}
                step={0.01}
                value={panX}
                onChange={(e) => setPan(Number(e.target.value), panY)}
              />
            </label>
            <label className="mt-2 flex flex-col gap-1 text-base text-muted">
              Pan Y
              <input
                type="range"
                min={-1}
                max={1}
                step={0.01}
                value={panY}
                onChange={(e) => setPan(panX, Number(e.target.value))}
              />
            </label>
          </section>
        </aside>

        <main
          className={`min-h-0 min-w-0 ${
            mobileTab === "canvas" ? "block" : "hidden"
          } lg:block`}
        >
          <PhotoPreview />
          {error ? (
            <p className="mt-2 text-center text-xs text-red-400">{error}</p>
          ) : null}
        </main>

        <aside
          className={`min-h-0 flex-col gap-3 overflow-auto rounded-lg border border-border bg-panel p-3 text-sm ${
            mobileTab === "ajustes" ? "flex" : "hidden"
          } lg:flex`}
        >
          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
              Ajustes
            </h2>
            {(
              [
                ["brightness", "Brillo"],
                ["contrast", "Contraste"],
                ["saturation", "Saturación"],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="mb-2 flex flex-col gap-1 text-base text-muted"
              >
                {label} {grade[key]}
                <input
                  type="range"
                  min={-50}
                  max={50}
                  step={1}
                  value={grade[key]}
                  onChange={(e) =>
                    setGrade({ [key]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
                Texto
              </h2>
              <button
                type="button"
                onClick={() => addText()}
                className="rounded px-2 py-0.5 text-xs text-accent hover:bg-accent-soft"
              >
                + Añadir
              </button>
            </div>
            <ul className="mb-2 flex flex-col gap-1">
              {texts.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => selectText(t.id)}
                    className={`w-full truncate rounded px-2 py-1 text-left text-xs ${
                      selectedTextId === t.id
                        ? "bg-accent-soft text-accent"
                        : "hover:bg-panel-elevated"
                    }`}
                  >
                    {t.text || "(vacío)"}
                  </button>
                </li>
              ))}
            </ul>
            {selectedText ? (
              <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-1 text-base text-muted">
                  Contenido
                  <input
                    value={selectedText.text}
                    onChange={(e) =>
                      updateText(selectedText.id, { text: e.target.value })
                    }
                    className="rounded border border-border bg-background px-2 py-1 text-xs"
                  />
                </label>
                <label className="flex flex-col gap-1 text-base text-muted">
                  Tamaño {selectedText.fontSize}
                  <input
                    type="range"
                    min={16}
                    max={160}
                    value={selectedText.fontSize}
                    onChange={(e) =>
                      updateText(selectedText.id, {
                        fontSize: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label className="flex flex-col gap-1 text-base text-muted">
                  Posición Y
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedText.y}
                    onChange={(e) =>
                      updateText(selectedText.id, {
                        y: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label className="flex items-center gap-2 text-base text-muted">
                  Color
                  <input
                    type="color"
                    value={selectedText.color}
                    onChange={(e) =>
                      updateText(selectedText.id, { color: e.target.value })
                    }
                  />
                </label>
                <button
                  type="button"
                  onClick={() => removeText(selectedText.id)}
                  className="rounded px-2 py-1 text-xs text-danger hover:bg-panel-elevated"
                >
                  Eliminar texto
                </button>
              </div>
            ) : null}
          </section>

          <section className="mt-auto flex flex-col gap-2 border-t border-border pt-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Exportar
            </h2>
            <button
              type="button"
              disabled={!baseBlobUrl}
              onClick={() => void onDownload("image/jpeg")}
              className="rounded-md bg-accent px-3 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-40"
            >
              Descargar JPG
            </button>
            <button
              type="button"
              disabled={!baseBlobUrl}
              onClick={() => void onDownload("image/png")}
              className="rounded-md border border-border px-3 py-2 text-xs hover:bg-panel-elevated disabled:opacity-40"
            >
              Descargar PNG
            </button>
            <button
              type="button"
              disabled={!baseBlobUrl || !projectId || saving}
              onClick={() => void onSaveAsset()}
              className="rounded-md border border-border px-3 py-2 text-xs hover:bg-panel-elevated disabled:opacity-40"
            >
              {saving ? "Guardando…" : "Guardar en biblioteca"}
            </button>
          </section>
        </aside>
      </div>

      <nav
        className="flex shrink-0 border-t border-border bg-panel pb-[max(0.35rem,env(safe-area-inset-bottom))] lg:hidden"
        aria-label="Secciones Photo"
      >
        {(
          [
            ["origen", "Origen"],
            ["canvas", "Lienzo"],
            ["ajustes", "Ajustes"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobileTab(id)}
            className={`flex min-h-11 flex-1 items-center justify-center text-xs ${
              mobileTab === id
                ? "bg-accent-soft text-accent"
                : "text-muted hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
