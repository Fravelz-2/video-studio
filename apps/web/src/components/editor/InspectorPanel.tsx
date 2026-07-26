"use client";

import { useState, type ReactNode } from "react";
import { IconChevronRight } from "@/components/icons";
import { EditableNumber } from "@/components/editor/EditableNumber";
import { KeyframeToggle } from "@/components/editor/KeyframeToggle";
import {
  getSelectedClip,
  getStudio,
  useProjectStore,
} from "@/stores/project-store";
import {
  resolveClipVisualAt,
  FONT_FAMILIES,
  type AnimProperty,
} from "@video-studio/core";

type Tab = "video" | "audio" | "color" | "efectos";

const INSPECTOR_TABS: Array<{ id: Tab; label: string }> = [
  { id: "video", label: "Video" },
  { id: "audio", label: "Audio" },
  { id: "color", label: "Color" },
  { id: "efectos", label: "Efectos" },
];

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  suffix,
  onChange,
  onGestureStart,
  onGestureEnd,
  disabled,
  keyframeProperty,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display?: string;
  suffix?: string;
  onChange: (v: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  disabled?: boolean;
  keyframeProperty?: AnimProperty;
}) {
  return (
    <div className={`block text-base text-muted ${disabled ? "opacity-50" : ""}`}>
      <span className="mb-1 flex items-center justify-between gap-1">
        <span className="flex items-center gap-1">
          {keyframeProperty ? (
            <KeyframeToggle property={keyframeProperty} label={label} />
          ) : null}
          <span>{label}</span>
        </span>
        <EditableNumber
          value={value}
          display={display}
          min={min}
          max={max}
          step={step}
          suffix={suffix}
          disabled={disabled}
          onChange={onChange}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onPointerDown={() => onGestureStart?.()}
        onPointerUp={() => onGestureEnd?.()}
        onPointerCancel={() => onGestureEnd?.()}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider w-full"
        style={{
          background: `linear-gradient(to right, var(--accent) ${
            ((value - min) / (max - min)) * 100
          }%, var(--border) ${((value - min) / (max - min)) * 100}%)`,
        }}
      />
    </div>
  );
}

function Accordion({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-transparent">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium"
      >
        {title}
        <span className="text-muted">{open ? "−" : "+"}</span>
      </button>
      {open ? <div className="space-y-3 px-3 pb-3">{children}</div> : null}
    </div>
  );
}

export function InspectorPanel() {
  const [tab, setTab] = useState<Tab>("video");
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectedClipIds = useProjectStore((s) => s.selectedClipIds);
  const colorEq = useProjectStore((s) => s.colorEq);
  const setColorEq = useProjectStore((s) => s.setColorEq);
  const updateSelectedClipTransform = useProjectStore(
    (s) => s.updateSelectedClipTransform,
  );
  const updateSelectedClipOpacity = useProjectStore(
    (s) => s.updateSelectedClipOpacity,
  );
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const deleteCanvasElement = useProjectStore((s) => s.deleteCanvasElement);
  const selectCanvasElement = useProjectStore((s) => s.selectCanvasElement);
  const toggleInspector = useProjectStore((s) => s.toggleInspector);
  const inspectorWidth = useProjectStore((s) => s.inspectorWidth);
  const setInspectorWidth = useProjectStore((s) => s.setInspectorWidth);
  const playhead = useProjectStore((s) => s.playhead);
  const applyAnimationPreset = useProjectStore((s) => s.applyAnimationPreset);
  const openModule = useProjectStore((s) => s.openModule);

  const studio = getStudio(project);
  const selectedEl = studio.canvasElements.find(
    (e) => e.id === studio.selectedElementId,
  );
  const selectedZoom = studio.zoomFragments.find(
    (z) => z.id === studio.selectedZoomId,
  );

  const found = getSelectedClip(project, selectedClipId);
  const clip = found?.clip;
  const multiCount = selectedClipIds.length;
  const multiSelect = multiCount > 1;
  const visual = clip ? resolveClipVisualAt(clip, playhead) : null;
  const scale = visual
    ? Math.round(((visual.transform.scaleX + visual.transform.scaleY) / 2) * 100)
    : 100;
  const opacity = visual ? Math.round(visual.opacity * 100) : 100;
  const crop = visual?.transform.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const posX = visual ? Math.round(visual.transform.x) : 0;
  const posY = visual ? Math.round(visual.transform.y) : 0;
  const rotation = visual?.transform.rotation ?? 0;
  const cropLeft = Math.round(crop.x * 100);
  const cropRight = Math.round((1 - crop.x - crop.w) * 100);
  const cropTop = Math.round(crop.y * 100);
  const cropBottom = Math.round((1 - crop.y - crop.h) * 100);

  const tabs = INSPECTOR_TABS;

  function startResize(e: React.PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = inspectorWidth;

    function onMove(ev: PointerEvent) {
      // Left edge: drag left → wider, drag right → narrower.
      const dx = startX - ev.clientX;
      setInspectorWidth(startW + dx);
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    }
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  return (
    <aside
      className="relative flex h-full min-h-0 shrink-0 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel p-3"
      style={{ width: inspectorWidth }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar ancho del inspector"
        title="Redimensionar inspector"
        onPointerDown={startResize}
        className="absolute inset-y-0 left-0 z-20 flex w-2 cursor-ew-resize items-center justify-center hover:bg-accent/20"
      >
        <span
          className="pointer-events-none h-10 w-0.5 rounded-full bg-border"
          aria-hidden
        />
      </div>
      <div className="flex items-stretch gap-0.5 border-b border-border">
        <div className="flex min-w-0 flex-1">
          {selectedEl ? (
            <p className="flex min-w-0 flex-1 items-center truncate px-1 py-2 text-xs font-medium text-accent">
              Elemento · {selectedEl.type}
            </p>
          ) : selectedZoom ? (
            <p className="flex min-w-0 flex-1 items-center truncate px-1 py-2 text-xs font-medium text-accent">
              Zoom · fragmento
            </p>
          ) : (
            tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.label}
                onClick={() => setTab(t.id)}
                className={`min-w-0 flex-1 truncate px-0.5 py-2 text-center text-xs ${
                  tab === t.id
                    ? "border-b-2 border-accent text-accent"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))
          )}
        </div>
        <button
          type="button"
          title="Ocultar inspector"
          aria-label="Ocultar panel inspector"
          onClick={() => toggleInspector()}
          className="shrink-0 self-center rounded-md p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
        >
          <IconChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {selectedEl ? (
          <Accordion title="Propiedades" defaultOpen>
            <SliderRow
              label="Opacidad"
              value={Math.round(selectedEl.opacity * 100)}
              min={0}
              max={100}
              step={1}
              display={`${Math.round(selectedEl.opacity * 100)}%`}
              onChange={(v) =>
                updateCanvasElement(selectedEl.id, { opacity: v / 100 })
              }
            />
            <div className="grid grid-cols-2 gap-2">
              <div className="text-base text-muted">
                <span className="mb-1 flex items-center justify-between">
                  <span>Posición X</span>
                  <EditableNumber
                    value={Math.round(selectedEl.x)}
                    display={`${Math.round(selectedEl.x)}%`}
                    min={-50}
                    max={150}
                    step={1}
                    onChange={(n) =>
                      updateCanvasElement(selectedEl.id, { x: n })
                    }
                  />
                </span>
                <input
                  type="range"
                  min={-50}
                  max={150}
                  step={1}
                  value={Math.round(selectedEl.x)}
                  aria-label="Posición X"
                  onChange={(e) =>
                    updateCanvasElement(selectedEl.id, {
                      x: Number(e.target.value),
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>
              <div className="text-base text-muted">
                <span className="mb-1 flex items-center justify-between">
                  <span>Posición Y</span>
                  <EditableNumber
                    value={Math.round(selectedEl.y)}
                    display={`${Math.round(selectedEl.y)}%`}
                    min={-50}
                    max={150}
                    step={1}
                    onChange={(n) =>
                      updateCanvasElement(selectedEl.id, { y: n })
                    }
                  />
                </span>
                <input
                  type="range"
                  min={-50}
                  max={150}
                  step={1}
                  value={Math.round(selectedEl.y)}
                  aria-label="Posición Y"
                  onChange={(e) =>
                    updateCanvasElement(selectedEl.id, {
                      y: Number(e.target.value),
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>
            </div>
            <SliderRow
              label="Rotación"
              value={selectedEl.rotation}
              min={-180}
              max={180}
              step={1}
              display={`${Math.round(selectedEl.rotation)}°`}
              onChange={(v) =>
                updateCanvasElement(selectedEl.id, { rotation: v })
              }
            />
            <div className="grid grid-cols-2 gap-2">
              <div className="text-base text-muted">
                <span className="mb-1 flex items-center justify-between">
                  <span>Ancho</span>
                  <EditableNumber
                    value={Math.round(selectedEl.width)}
                    display={`${Math.round(selectedEl.width)}%`}
                    min={1}
                    max={200}
                    step={1}
                    onChange={(n) =>
                      updateCanvasElement(selectedEl.id, { width: n })
                    }
                  />
                </span>
              </div>
              <div className="text-base text-muted">
                <span className="mb-1 flex items-center justify-between">
                  <span>Alto</span>
                  <EditableNumber
                    value={Math.round(selectedEl.height)}
                    display={`${Math.round(selectedEl.height)}%`}
                    min={1}
                    max={200}
                    step={1}
                    onChange={(n) =>
                      updateCanvasElement(selectedEl.id, { height: n })
                    }
                  />
                </span>
              </div>
            </div>
            {selectedEl.type === "text" ? (
              <>
                <label className="block text-base text-muted">
                  Texto
                  <input
                    type="text"
                    value={selectedEl.content}
                    onChange={(e) =>
                      updateCanvasElement(selectedEl.id, {
                        content: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded border border-border bg-panel-elevated px-2 py-1 text-xs text-foreground outline-none focus:border-accent"
                  />
                </label>
                <SliderRow
                  label="Tamaño de letra"
                  value={selectedEl.fontSize}
                  min={8}
                  max={200}
                  step={1}
                  display={`${Math.round(selectedEl.fontSize)}`}
                  onChange={(v) =>
                    updateCanvasElement(selectedEl.id, { fontSize: v })
                  }
                />
                <label className="block text-base text-muted">
                  Fuente
                  <select
                    value={selectedEl.fontFamily}
                    onChange={(e) =>
                      updateCanvasElement(selectedEl.id, {
                        fontFamily: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded border border-border bg-panel-elevated px-2 py-1 text-xs text-foreground outline-none focus:border-accent"
                  >
                    {FONT_FAMILIES.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                    {!FONT_FAMILIES.includes(
                      selectedEl.fontFamily as (typeof FONT_FAMILIES)[number],
                    ) ? (
                      <option value={selectedEl.fontFamily}>
                        {selectedEl.fontFamily}
                      </option>
                    ) : null}
                  </select>
                </label>
                <label className="block text-base text-muted">
                  Grosor
                  <select
                    value={selectedEl.fontWeight}
                    onChange={(e) =>
                      updateCanvasElement(selectedEl.id, {
                        fontWeight: e.target.value as
                          | "normal"
                          | "medium"
                          | "bold",
                      })
                    }
                    className="mt-1 w-full rounded border border-border bg-panel-elevated px-2 py-1 text-xs text-foreground outline-none focus:border-accent"
                  >
                    <option value="normal">Normal</option>
                    <option value="medium">Medium</option>
                    <option value="bold">Negrita</option>
                  </select>
                </label>
              </>
            ) : null}
            {(selectedEl.type === "text" || selectedEl.type === "svg") &&
            "color" in selectedEl ? (
              <label className="block text-base text-muted">
                Color
                <input
                  type="color"
                  value={selectedEl.color ?? "#ffffff"}
                  onChange={(e) =>
                    updateCanvasElement(selectedEl.id, { color: e.target.value })
                  }
                  className="mt-1 h-8 w-full cursor-pointer rounded border border-border bg-panel-elevated"
                />
              </label>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => selectCanvasElement(null)}
                className="flex-1 rounded border border-border py-1 text-base text-muted"
              >
                Deseleccionar
              </button>
              <button
                type="button"
                onClick={() => deleteCanvasElement(selectedEl.id)}
                className="flex-1 rounded border border-danger/40 py-1 text-base text-danger"
              >
                Eliminar
              </button>
            </div>
          </Accordion>
        ) : null}

        {!selectedEl && selectedZoom ? (
          <div className="space-y-3 p-3">
            <p className="text-xs text-muted">
              Zoom {selectedZoom.startTime.toFixed(1)}s –{" "}
              {selectedZoom.endTime.toFixed(1)}s · nivel {selectedZoom.zoomLevel}
            </p>
            <p className="text-base text-muted">
              Edita foco, velocidad y movimiento en el módulo Zoom.
            </p>
            <button
              type="button"
              onClick={() => openModule("zoom")}
              className="w-full rounded border border-border px-2 py-1.5 text-base hover:border-accent"
            >
              Abrir módulo Zoom
            </button>
          </div>
        ) : null}

        {!selectedEl && !selectedZoom && !clip && tab === "video" ? (
          <p className="p-3 text-xs text-muted">Selecciona un clip en la timeline.</p>
        ) : null}

        {!selectedEl && !selectedZoom && tab === "video" && clip ? (
          <>
            {multiSelect ? (
              <p className="mb-2 rounded border border-accent/30 bg-accent/10 px-2 py-1.5 text-xs text-accent">
                {multiCount} clips seleccionados — se aplican a todos. Los
                sliders muestran el clip primario.
              </p>
            ) : null}
            <Accordion title="Transformar">
              <div className="mb-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  className="rounded border border-border px-2 py-0.5 text-xs text-muted hover:text-foreground"
                  onClick={() => applyAnimationPreset("fadeIn")}
                >
                  Fade in
                </button>
                <button
                  type="button"
                  className="rounded border border-border px-2 py-0.5 text-xs text-muted hover:text-foreground"
                  onClick={() => applyAnimationPreset("fadeOut")}
                >
                  Fade out
                </button>
                <button
                  type="button"
                  className="rounded border border-border px-2 py-0.5 text-xs text-muted hover:text-foreground"
                  onClick={() => applyAnimationPreset("zoomPunch")}
                >
                  Zoom punch
                </button>
              </div>
              <SliderRow
                label="Escala"
                keyframeProperty="scaleX"
                value={scale}
                min={10}
                max={300}
                step={1}
                display={`${scale}%`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => {
                  const s = v / 100;
                  updateSelectedClipTransform({ scaleX: s, scaleY: s });
                }}
              />
              <div className="grid grid-cols-2 gap-2">
                <div className="text-base text-muted">
                  <span className="mb-1 flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1">
                      <KeyframeToggle property="x" label="Posición X" />
                      Posición X
                    </span>
                    <EditableNumber
                      value={posX}
                      display={`${posX}%`}
                      min={-100}
                      max={100}
                      step={1}
                      onGestureStart={beginGesture}
                      onGestureEnd={endGesture}
                      onChange={(n) => updateSelectedClipTransform({ x: n })}
                    />
                  </span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={1}
                    value={posX}
                    aria-label="Posición X"
                    onPointerDown={() => beginGesture()}
                    onPointerUp={() => endGesture()}
                    onPointerCancel={() => endGesture()}
                    onChange={(e) =>
                      updateSelectedClipTransform({ x: Number(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </div>
                <div className="text-base text-muted">
                  <span className="mb-1 flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1">
                      <KeyframeToggle property="y" label="Posición Y" />
                      Posición Y
                    </span>
                    <EditableNumber
                      value={posY}
                      display={`${posY}%`}
                      min={-100}
                      max={100}
                      step={1}
                      onGestureStart={beginGesture}
                      onGestureEnd={endGesture}
                      onChange={(n) => updateSelectedClipTransform({ y: n })}
                    />
                  </span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    step={1}
                    value={posY}
                    aria-label="Posición Y"
                    onPointerDown={() => beginGesture()}
                    onPointerUp={() => endGesture()}
                    onPointerCancel={() => endGesture()}
                    onChange={(e) =>
                      updateSelectedClipTransform({ y: Number(e.target.value) })
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </div>              <SliderRow
                label="Rotación"
                keyframeProperty="rotation"
                value={rotation}
                min={-180}
                max={180}
                step={1}
                display={`${Math.round(rotation)}°`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => updateSelectedClipTransform({ rotation: v })}
              />
              <SliderRow
                label="Opacidad"
                keyframeProperty="opacity"
                value={opacity}
                min={0}
                max={100}
                step={1}
                display={`${opacity}%`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => updateSelectedClipOpacity(v / 100)}
              />
            </Accordion>
            <Accordion title="Recortar">
              <SliderRow
                label="Izquierda"
                value={cropLeft}
                min={0}
                max={90}
                step={1}
                display={`${cropLeft}%`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => {
                  const x = v / 100;
                  const w = Math.max(0.05, 1 - x - cropRight / 100);
                  updateSelectedClipTransform({
                    crop: { x, y: crop.y, w, h: crop.h },
                  });
                }}
              />
              <SliderRow
                label="Derecha"
                value={cropRight}
                min={0}
                max={90}
                step={1}
                display={`${cropRight}%`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => {
                  const right = v / 100;
                  const w = Math.max(0.05, 1 - crop.x - right);
                  updateSelectedClipTransform({
                    crop: { x: crop.x, y: crop.y, w, h: crop.h },
                  });
                }}
              />
              <SliderRow
                label="Arriba"
                value={cropTop}
                min={0}
                max={90}
                step={1}
                display={`${cropTop}%`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => {
                  const y = v / 100;
                  const h = Math.max(0.05, 1 - y - cropBottom / 100);
                  updateSelectedClipTransform({
                    crop: { x: crop.x, y, w: crop.w, h },
                  });
                }}
              />
              <SliderRow
                label="Abajo"
                value={cropBottom}
                min={0}
                max={90}
                step={1}
                display={`${cropBottom}%`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => {
                  const bottom = v / 100;
                  const h = Math.max(0.05, 1 - crop.y - bottom);
                  updateSelectedClipTransform({
                    crop: { x: crop.x, y: crop.y, w: crop.w, h },
                  });
                }}
              />
            </Accordion>
            <Accordion title="Composición" defaultOpen={false}>
              <label className="flex items-center justify-between text-base text-muted opacity-60">
                Blend normal
                <input
                  type="checkbox"
                  checked
                  disabled
                  title="Próximamente"
                  className="accent-accent"
                />
              </label>
              <p className="text-base text-muted">Próximamente</p>
            </Accordion>
            <Accordion title="Estabilización" defaultOpen={false}>
              <label className="flex items-center justify-between text-base text-muted opacity-60">
                Activar
                <input
                  type="checkbox"
                  disabled
                  title="Próximamente"
                  className="accent-accent"
                />
              </label>
              <p className="text-base text-muted">Próximamente</p>
            </Accordion>
          </>
        ) : null}

        {!selectedEl && !selectedZoom && tab === "audio" ? (
          <div className="space-y-3 p-3">
            <SliderRow
              label="Ganancia"
              value={0}
              min={-24}
              max={12}
              step={0.5}
              display="0 dB"
              disabled
              onChange={() => {}}
            />
            <p className="text-base text-muted">
              Motor de audio por clip — próximamente. Usa el módulo Audio para
              mute/volumen maestro.
            </p>
          </div>
        ) : null}

        {!selectedEl && !selectedZoom && tab === "color" ? (
          <div className="space-y-3 p-3">
            <p className="text-xs text-muted">
              Color de secuencia (look global), no del clip seleccionado.
            </p>
            <SliderRow
              label="Brillo"
              value={colorEq.brightness}
              min={-1}
              max={1}
              step={0.05}
              onGestureStart={beginGesture}
              onGestureEnd={endGesture}
              onChange={(v) => setColorEq((c) => ({ ...c, brightness: v }))}
            />
            <SliderRow
              label="Contraste"
              value={colorEq.contrast}
              min={0.5}
              max={2}
              step={0.05}
              onGestureStart={beginGesture}
              onGestureEnd={endGesture}
              onChange={(v) => setColorEq((c) => ({ ...c, contrast: v }))}
            />
            <SliderRow
              label="Saturación"
              value={colorEq.saturation}
              min={0}
              max={2}
              step={0.05}
              onGestureStart={beginGesture}
              onGestureEnd={endGesture}
              onChange={(v) => setColorEq((c) => ({ ...c, saturation: v }))}
            />
          </div>
        ) : null}

        {!selectedEl && !selectedZoom && tab === "efectos" ? (
          <div className="p-3 text-xs text-muted">
            Efectos de clip aún no disponibles. El módulo Zoom gestiona zoom
            cinemático de secuencia.
          </div>
        ) : null}
      </div>
    </aside>
  );
}
