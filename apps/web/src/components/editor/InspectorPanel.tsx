"use client";

import { useState, type ReactNode } from "react";
import { IconChevronRight, IconX } from "@/components/icons";
import { EditableNumber } from "@/components/editor/EditableNumber";
import { EffectStackPanel } from "@/components/editor/EffectStackPanel";
import { KeyframeToggle } from "@/components/editor/KeyframeToggle";
import { useThrottledPlayhead } from "@/hooks/useThrottledPlayhead";
import {
  getSelectedClip,
  getStudio,
  useProjectStore,
} from "@/stores/project-store";
import {
  resolveClipVisualAt,
  resolveLookAt,
  resolveCanvasElementAt,
  compositionDuration,
  CLIP_FILTER_PRESETS,
  clipFilterId,
  clipSpeedRate,
  catalogIdForTransition,
  DEFAULT_TEXT_BACKGROUND_GRADIENT,
  DEFAULT_TEXT_BACKGROUND_SOLID,
  DEFAULT_TEXT_CORNER_RADII,
  DEFAULT_TEXT_PADDING,
  FONT_FAMILIES,
  TRANSITION_CATALOG,
  transitionFromCatalogId,
  CLIENT_ONLY_VISUALS_WARNING_ES,
  type AnimProperty,
  type ClipFilterId,
  type TemplateVariableKey,
  type TextBackgroundFit,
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
  keyframeScope,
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
  keyframeScope?: "clip" | "look" | "canvas";
}) {
  return (
    <div className={`block text-base text-muted ${disabled ? "opacity-50" : ""}`}>
      <span className="mb-1 flex items-center justify-between gap-1">
        <span className="flex items-center gap-1">
          {keyframeProperty ? (
            <KeyframeToggle
              property={keyframeProperty}
              label={label}
              scope={keyframeScope}
            />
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
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium"
      >
        {title}
        <span className="text-muted" aria-hidden>
          {open ? "−" : "+"}
        </span>
      </button>
      {open ? <div className="space-y-3 px-3 pb-3">{children}</div> : null}
    </div>
  );
}

type InspectorProps = {
  variant?: "dock" | "sheet";
};

export function InspectorPanel({ variant = "dock" }: InspectorProps) {
  const [tab, setTab] = useState<Tab>("video");
  const sheet = variant === "sheet";
  const project = useProjectStore((s) => s.project);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectedClipIds = useProjectStore((s) => s.selectedClipIds);
  const setColorEq = useProjectStore((s) => s.setColorEq);
  const updateSelectedClipTransform = useProjectStore(
    (s) => s.updateSelectedClipTransform,
  );
  const updateSelectedClipOpacity = useProjectStore(
    (s) => s.updateSelectedClipOpacity,
  );
  const updateSelectedClipGain = useProjectStore(
    (s) => s.updateSelectedClipGain,
  );
  const updateSelectedClipSpeed = useProjectStore(
    (s) => s.updateSelectedClipSpeed,
  );
  const updateSelectedClipFilter = useProjectStore(
    (s) => s.updateSelectedClipFilter,
  );
  const addEffectFromCatalog = useProjectStore((s) => s.addEffectFromCatalog);
  const updateSelectedClipMask = useProjectStore(
    (s) => s.updateSelectedClipMask,
  );
  const setSelectedClipMaskKind = useProjectStore(
    (s) => s.setSelectedClipMaskKind,
  );
  const applyEngravedFramePreset = useProjectStore(
    (s) => s.applyEngravedFramePreset,
  );
  const updateSelectedClipTransitionOut = useProjectStore(
    (s) => s.updateSelectedClipTransitionOut,
  );
  const beginGesture = useProjectStore((s) => s.beginGesture);
  const endGesture = useProjectStore((s) => s.endGesture);
  const updateCanvasElement = useProjectStore((s) => s.updateCanvasElement);
  const deleteCanvasElement = useProjectStore((s) => s.deleteCanvasElement);
  const selectCanvasElement = useProjectStore((s) => s.selectCanvasElement);
  const toggleInspector = useProjectStore((s) => s.toggleInspector);
  const inspectorWidth = useProjectStore((s) => s.inspectorWidth);
  const setInspectorWidth = useProjectStore((s) => s.setInspectorWidth);
  const playhead = useThrottledPlayhead(10);
  const applyAnimationPreset = useProjectStore((s) => s.applyAnimationPreset);
  const slipSelectedClip = useProjectStore((s) => s.slipSelectedClip);
  const slideSelectedClip = useProjectStore((s) => s.slideSelectedClip);
  const rollSelectedCut = useProjectStore((s) => s.rollSelectedCut);
  const insertSpacerAtPlayhead = useProjectStore(
    (s) => s.insertSpacerAtPlayhead,
  );
  const closeGapsOnSelectedTrack = useProjectStore(
    (s) => s.closeGapsOnSelectedTrack,
  );

  const studio = getStudio(project);
  const selectedElRaw = studio.canvasElements.find(
    (e) => e.id === studio.selectedElementId,
  );
  const selectedEl = selectedElRaw
    ? resolveCanvasElementAt(
        selectedElRaw,
        playhead,
        compositionDuration(project),
      )
    : null;
  const lookAtPlayhead = resolveLookAt(studio, playhead);

  const found = getSelectedClip(project, selectedClipId);
  const clip = found?.clip;
  const multiCount = selectedClipIds.length;
  const multiSelect = multiCount > 1;
  const visual = clip ? resolveClipVisualAt(clip, playhead) : null;
  const scale = visual
    ? Math.round(((visual.transform.scaleX + visual.transform.scaleY) / 2) * 100)
    : 100;
  const opacity = visual ? Math.round(visual.opacity * 100) : 100;
  const gainDb = visual
    ? Math.round(
        (visual.gain <= 0 ? -24 : 20 * Math.log10(visual.gain)) * 2,
      ) / 2
    : 0;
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
      className={
        sheet
          ? "relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-panel p-3"
          : "relative flex h-full min-h-0 shrink-0 flex-col overflow-hidden rounded-[var(--panel-radius)] bg-panel p-3"
      }
      style={sheet ? undefined : { width: inspectorWidth }}
      aria-label="Inspector"
    >
      {!sheet ? (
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
      ) : (
        <div className="mb-2 flex h-10 shrink-0 items-center justify-between">
          <h2 className="text-sm font-medium">Inspector</h2>
          <button
            type="button"
            title="Cerrar"
            aria-label="Cerrar inspector"
            onClick={() => toggleInspector()}
            className="flex h-11 w-11 items-center justify-center rounded-md text-muted hover:bg-panel-elevated hover:text-foreground"
          >
            <IconX className="h-5 w-5" />
          </button>
        </div>
      )}
      <div className="flex items-stretch gap-0.5 border-b border-border">
        <div className="flex min-w-0 flex-1">
          {selectedEl ? (
            <p className="flex min-w-0 flex-1 items-center truncate px-1 py-2 text-xs font-medium text-accent">
              Elemento · {selectedEl.type}
            </p>
          ) : (
            <div
              role="tablist"
              aria-label="Secciones del inspector"
              className="flex min-w-0 flex-1"
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  title={t.label}
                  aria-selected={tab === t.id}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                    e.preventDefault();
                    const list = Array.from(
                      e.currentTarget.parentElement?.querySelectorAll<HTMLElement>(
                        '[role="tab"]',
                      ) ?? [],
                    );
                    const idx = list.indexOf(e.currentTarget);
                    if (idx < 0 || list.length === 0) return;
                    const nextIdx =
                      e.key === "ArrowRight"
                        ? (idx + 1) % list.length
                        : (idx - 1 + list.length) % list.length;
                    const next = tabs[nextIdx]!;
                    setTab(next.id);
                    list[nextIdx]?.focus();
                  }}
                  className={`min-w-0 flex-1 truncate px-0.5 py-2 text-center text-xs ${
                    tab === t.id
                      ? "border-b-2 border-accent text-accent"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {!sheet ? (
          <button
            type="button"
            title="Ocultar inspector"
            aria-label="Ocultar panel inspector"
            onClick={() => toggleInspector()}
            className="shrink-0 self-center rounded-md p-1.5 text-muted hover:bg-panel-elevated hover:text-foreground"
          >
            <IconChevronRight className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {selectedEl ? (
          <Accordion title="Propiedades" defaultOpen>
            <label className="mb-3 block text-base text-muted">
              Vincular a variable…
              <select
                defaultValue=""
                onChange={(e) => {
                  const key = e.target.value as TemplateVariableKey | "";
                  e.target.value = "";
                  if (!key) return;
                  const add = useProjectStore.getState().addDraftTemplateBinding;
                  if (key === "color") {
                    if (selectedEl.type === "text") {
                      add({
                        variableKey: "color",
                        target: {
                          kind: "canvasTextColor",
                          elementId: selectedEl.id,
                        },
                      });
                    } else if (selectedEl.type === "svg") {
                      add({
                        variableKey: "color",
                        target: {
                          kind: "canvasSvgColor",
                          elementId: selectedEl.id,
                        },
                      });
                    }
                    return;
                  }
                  if (selectedEl.type === "text") {
                    add({
                      variableKey: key,
                      target: {
                        kind: "canvasTextContent",
                        elementId: selectedEl.id,
                      },
                    });
                  }
                }}
                className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
              >
                <option value="">Elegir…</option>
                <option value="url">URL</option>
                <option value="texto">Texto</option>
                <option value="color">Color</option>
              </select>
            </label>
            <SliderRow
              label="Opacidad"
              keyframeProperty="opacity"
              keyframeScope="canvas"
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
                  <span className="flex items-center gap-1">
                    <KeyframeToggle
                      property="x"
                      label="Posición X"
                      scope="canvas"
                    />
                    <span>Posición X</span>
                  </span>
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
                  <span className="flex items-center gap-1">
                    <KeyframeToggle
                      property="y"
                      label="Posición Y"
                      scope="canvas"
                    />
                    <span>Posición Y</span>
                  </span>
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
            <SliderRow
              label="Ancho"
              keyframeProperty="width"
              keyframeScope="canvas"
              value={selectedEl.width}
              min={1}
              max={200}
              step={1}
              display={`${Math.round(selectedEl.width)}%`}
              onChange={(v) =>
                updateCanvasElement(selectedEl.id, { width: v })
              }
            />
            <SliderRow
              label="Alto"
              keyframeProperty="height"
              keyframeScope="canvas"
              value={selectedEl.height}
              min={1}
              max={200}
              step={1}
              display={`${Math.round(selectedEl.height)}%`}
              onChange={(v) =>
                updateCanvasElement(selectedEl.id, { height: v })
              }
            />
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
            {selectedEl.type === "text" ? (
              <Accordion title="Fondo" defaultOpen={Boolean(selectedEl.background)}>
                <label className="block text-base text-muted">
                  Tipo
                  <select
                    value={selectedEl.background?.kind ?? "none"}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "none") {
                        updateCanvasElement(selectedEl.id, {
                          background: undefined,
                        });
                        return;
                      }
                      if (v === "solid") {
                        updateCanvasElement(selectedEl.id, {
                          background: {
                            ...(selectedEl.background?.kind === "solid"
                              ? selectedEl.background
                              : DEFAULT_TEXT_BACKGROUND_SOLID),
                          },
                          padding: selectedEl.padding ?? DEFAULT_TEXT_PADDING,
                          borderRadius:
                            selectedEl.borderRadius ?? DEFAULT_TEXT_CORNER_RADII,
                          backgroundFit: selectedEl.backgroundFit ?? "hug",
                        });
                        return;
                      }
                      updateCanvasElement(selectedEl.id, {
                        background: {
                          ...(selectedEl.background?.kind === "gradient"
                            ? selectedEl.background
                            : DEFAULT_TEXT_BACKGROUND_GRADIENT),
                        },
                        padding: selectedEl.padding ?? DEFAULT_TEXT_PADDING,
                        borderRadius:
                          selectedEl.borderRadius ?? DEFAULT_TEXT_CORNER_RADII,
                        backgroundFit: selectedEl.backgroundFit ?? "hug",
                      });
                    }}
                    className="mt-1 w-full rounded border border-border bg-panel-elevated px-2 py-1 text-xs text-foreground outline-none focus:border-accent"
                  >
                    <option value="none">Ninguno</option>
                    <option value="solid">Sólido</option>
                    <option value="gradient">Degradado</option>
                  </select>
                </label>
                {selectedEl.background?.kind === "solid" ? (
                  <>
                    <label className="block text-base text-muted">
                      Color de fondo
                      <input
                        type="color"
                        value={selectedEl.background.color}
                        onChange={(e) => {
                          const bg = selectedEl.background;
                          if (bg?.kind !== "solid") return;
                          updateCanvasElement(selectedEl.id, {
                            background: {
                              kind: "solid",
                              color: e.target.value,
                              opacity: bg.opacity,
                            },
                          });
                        }}
                        className="mt-1 h-8 w-full cursor-pointer rounded border border-border bg-panel-elevated"
                      />
                    </label>
                    <SliderRow
                      label="Opacidad fondo"
                      value={selectedEl.background.opacity}
                      min={0}
                      max={1}
                      step={0.05}
                      display={`${Math.round(selectedEl.background.opacity * 100)}%`}
                      onChange={(v) => {
                        const bg = selectedEl.background;
                        if (bg?.kind !== "solid") return;
                        updateCanvasElement(selectedEl.id, {
                          background: {
                            kind: "solid",
                            color: bg.color,
                            opacity: v,
                          },
                        });
                      }}
                    />
                  </>
                ) : null}
                {selectedEl.background?.kind === "gradient" ? (
                  <>
                    <label className="block text-base text-muted">
                      Color A
                      <input
                        type="color"
                        value={selectedEl.background.colorA}
                        onChange={(e) => {
                          const bg = selectedEl.background;
                          if (bg?.kind !== "gradient") return;
                          updateCanvasElement(selectedEl.id, {
                            background: {
                              kind: "gradient",
                              colorA: e.target.value,
                              colorB: bg.colorB,
                              opacity: bg.opacity,
                              angleDeg: bg.angleDeg,
                            },
                          });
                        }}
                        className="mt-1 h-8 w-full cursor-pointer rounded border border-border bg-panel-elevated"
                      />
                    </label>
                    <label className="block text-base text-muted">
                      Color B
                      <input
                        type="color"
                        value={selectedEl.background.colorB}
                        onChange={(e) => {
                          const bg = selectedEl.background;
                          if (bg?.kind !== "gradient") return;
                          updateCanvasElement(selectedEl.id, {
                            background: {
                              kind: "gradient",
                              colorA: bg.colorA,
                              colorB: e.target.value,
                              opacity: bg.opacity,
                              angleDeg: bg.angleDeg,
                            },
                          });
                        }}
                        className="mt-1 h-8 w-full cursor-pointer rounded border border-border bg-panel-elevated"
                      />
                    </label>
                    <SliderRow
                      label="Opacidad fondo"
                      value={selectedEl.background.opacity}
                      min={0}
                      max={1}
                      step={0.05}
                      display={`${Math.round(selectedEl.background.opacity * 100)}%`}
                      onChange={(v) => {
                        const bg = selectedEl.background;
                        if (bg?.kind !== "gradient") return;
                        updateCanvasElement(selectedEl.id, {
                          background: {
                            kind: "gradient",
                            colorA: bg.colorA,
                            colorB: bg.colorB,
                            opacity: v,
                            angleDeg: bg.angleDeg,
                          },
                        });
                      }}
                    />
                    <SliderRow
                      label="Ángulo"
                      value={selectedEl.background.angleDeg}
                      min={0}
                      max={360}
                      step={1}
                      display={`${Math.round(selectedEl.background.angleDeg)}°`}
                      onChange={(v) => {
                        const bg = selectedEl.background;
                        if (bg?.kind !== "gradient") return;
                        updateCanvasElement(selectedEl.id, {
                          background: {
                            kind: "gradient",
                            colorA: bg.colorA,
                            colorB: bg.colorB,
                            opacity: bg.opacity,
                            angleDeg: v,
                          },
                        });
                      }}
                    />
                  </>
                ) : null}
                {selectedEl.background ? (
                  <>
                    <label className="block text-base text-muted">
                      Ajuste
                      <select
                        value={selectedEl.backgroundFit ?? "hug"}
                        onChange={(e) =>
                          updateCanvasElement(selectedEl.id, {
                            backgroundFit: e.target.value as TextBackgroundFit,
                          })
                        }
                        className="mt-1 w-full rounded border border-border bg-panel-elevated px-2 py-1 text-xs text-foreground outline-none focus:border-accent"
                      >
                        <option value="hug">Ajustar al texto</option>
                        <option value="fill">Estirar al cuadro</option>
                      </select>
                    </label>
                    <p className="mb-1 mt-2 text-xs text-muted">Padding</p>
                    {(
                      [
                        ["top", "Arriba"],
                        ["right", "Derecha"],
                        ["bottom", "Abajo"],
                        ["left", "Izquierda"],
                      ] as const
                    ).map(([key, label]) => {
                      const pad =
                        selectedEl.padding ?? DEFAULT_TEXT_PADDING;
                      return (
                        <SliderRow
                          key={key}
                          label={label}
                          value={pad[key]}
                          min={0}
                          max={80}
                          step={1}
                          display={`${Math.round(pad[key])}`}
                          onChange={(v) =>
                            updateCanvasElement(selectedEl.id, {
                              padding: { ...pad, [key]: v },
                            })
                          }
                        />
                      );
                    })}
                    <p className="mb-1 mt-2 text-xs text-muted">Esquinas</p>
                    {(
                      [
                        ["tl", "Sup. izq."],
                        ["tr", "Sup. der."],
                        ["br", "Inf. der."],
                        ["bl", "Inf. izq."],
                      ] as const
                    ).map(([key, label]) => {
                      const radii =
                        selectedEl.borderRadius ?? DEFAULT_TEXT_CORNER_RADII;
                      return (
                        <SliderRow
                          key={key}
                          label={label}
                          value={radii[key]}
                          min={0}
                          max={64}
                          step={1}
                          display={`${Math.round(radii[key])}`}
                          onChange={(v) =>
                            updateCanvasElement(selectedEl.id, {
                              borderRadius: { ...radii, [key]: v },
                            })
                          }
                        />
                      );
                    })}
                  </>
                ) : null}
              </Accordion>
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

        {!selectedEl && !clip && tab === "video" ? (
          <div className="rounded-md border border-dashed border-border p-3">
            <p className="text-xs font-medium text-foreground">
              Nada seleccionado
            </p>
            <p className="mt-1 text-xs text-muted">
              Selecciona un clip en la timeline o un elemento del canvas para
              editar transformación, crop y animaciones.
            </p>
          </div>
        ) : null}

        {!selectedEl && tab === "video" && clip ? (
          <>
            {multiSelect ? (
              <p className="mb-2 rounded border border-accent/30 bg-accent/10 px-2 py-1.5 text-xs text-accent">
                {multiCount} clips seleccionados — se aplican a todos. Los
                sliders muestran el clip primario.
              </p>
            ) : (
              <label className="mb-3 block text-base text-muted">
                Vincular a variable…
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const key = e.target.value as TemplateVariableKey | "";
                    e.target.value = "";
                    if (
                      (key !== "logo" && key !== "video") ||
                      !found
                    ) {
                      return;
                    }
                    useProjectStore.getState().addDraftTemplateBinding({
                      variableKey: key,
                      target: {
                        kind: "clipAssetId",
                        trackId: found.track.id,
                        clipId: clip.id,
                      },
                    });
                  }}
                  className="mt-1 w-full rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-xs outline-none focus:border-accent"
                >
                  <option value="">Elegir…</option>
                  <option value="logo">Logo (reemplazar asset)</option>
                  <option value="video">Video (reemplazar asset)</option>
                </select>
              </label>
            )}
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
                <button
                  type="button"
                  className="rounded border border-border px-2 py-0.5 text-xs text-muted hover:text-foreground"
                  onClick={() => applyAnimationPreset("slideIn")}
                >
                  Slide in
                </button>
                <button
                  type="button"
                  className="rounded border border-border px-2 py-0.5 text-xs text-muted hover:text-foreground"
                  onClick={() => applyAnimationPreset("kenBurnsIn")}
                >
                  Ken Burns +
                </button>
                <button
                  type="button"
                  className="rounded border border-border px-2 py-0.5 text-xs text-muted hover:text-foreground"
                  onClick={() => applyAnimationPreset("kenBurnsLeft")}
                >
                  Ken Burns ←
                </button>
                <button
                  type="button"
                  className="rounded border border-border px-2 py-0.5 text-xs text-muted hover:text-foreground"
                  onClick={() => applyAnimationPreset("kenBurnsRight")}
                >
                  Ken Burns →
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
                keyframeProperty="cropX"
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
                keyframeProperty="cropW"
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
                keyframeProperty="cropY"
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
                keyframeProperty="cropH"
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
          </>
        ) : null}

        {!selectedEl && tab === "audio" ? (
          !clip ? (
            <div className="rounded-md border border-dashed border-border p-3">
              <p className="text-xs font-medium text-foreground">
                Nada seleccionado
              </p>
              <p className="mt-1 text-xs text-muted">
                Selecciona un clip en la timeline para ajustar su ganancia.
              </p>
            </div>
          ) : (
            <div className="space-y-3 p-3">
              <SliderRow
                label="Ganancia"
                keyframeProperty="gain"
                value={Math.min(12, Math.max(-24, gainDb))}
                min={-24}
                max={12}
                step={0.5}
                display={`${Math.min(12, Math.max(-24, gainDb)).toFixed(1)} dB`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => updateSelectedClipGain(v)}
              />
            </div>
          )
        ) : null}

        {!selectedEl && tab === "color" ? (
          <div className="space-y-3 p-3">
            <p className="text-xs text-muted">
              Color de secuencia (look global), no del clip seleccionado.
            </p>
            <SliderRow
              label="Brillo"
              keyframeProperty="brightness"
              keyframeScope="look"
              value={lookAtPlayhead.colorGrade.brightness}
              min={-1}
              max={1}
              step={0.05}
              onGestureStart={beginGesture}
              onGestureEnd={endGesture}
              onChange={(v) => setColorEq((c) => ({ ...c, brightness: v }))}
            />
            <SliderRow
              label="Contraste"
              keyframeProperty="contrast"
              keyframeScope="look"
              value={lookAtPlayhead.colorGrade.contrast}
              min={0.5}
              max={2}
              step={0.05}
              onGestureStart={beginGesture}
              onGestureEnd={endGesture}
              onChange={(v) => setColorEq((c) => ({ ...c, contrast: v }))}
            />
            <SliderRow
              label="Saturación"
              keyframeProperty="saturation"
              keyframeScope="look"
              value={lookAtPlayhead.colorGrade.saturation}
              min={0}
              max={2}
              step={0.05}
              onGestureStart={beginGesture}
              onGestureEnd={endGesture}
              onChange={(v) => setColorEq((c) => ({ ...c, saturation: v }))}
            />
          </div>
        ) : null}

        {!selectedEl && tab === "efectos" ? (
          !clip ? (
            <div className="rounded-md border border-dashed border-border p-3">
              <p className="text-xs font-medium text-foreground">
                Nada seleccionado
              </p>
              <p className="mt-1 text-xs text-muted">
                Selecciona un clip en la timeline para añadir o reordenar
                efectos.
              </p>
            </div>
          ) : (
            <div className="space-y-4 p-3">
              <p className="rounded-md border border-border bg-panel-elevated px-2 py-1.5 text-[11px] leading-snug text-muted">
                {CLIENT_ONLY_VISUALS_WARNING_ES}
              </p>
              <div className="space-y-2">
                <p className="text-xs font-medium">Edición NLE</p>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                    onClick={() => slipSelectedClip(-0.1)}
                    title="Slip −0.1s"
                  >
                    Slip ←
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                    onClick={() => slipSelectedClip(0.1)}
                    title="Slip +0.1s"
                  >
                    Slip →
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                    onClick={() => slideSelectedClip(-0.1)}
                  >
                    Slide ←
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                    onClick={() => slideSelectedClip(0.1)}
                  >
                    Slide →
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                    onClick={() => rollSelectedCut(-0.1)}
                  >
                    Roll ←
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                    onClick={() => rollSelectedCut(0.1)}
                  >
                    Roll →
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                    onClick={() => insertSpacerAtPlayhead(1)}
                  >
                    Spacer 1s
                  </button>
                  <button
                    type="button"
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                    onClick={() => closeGapsOnSelectedTrack()}
                  >
                    Cerrar huecos
                  </button>
                </div>
              </div>
              <EffectStackPanel clip={clip} />
              <SliderRow
                label="Velocidad"
                value={clipSpeedRate(clip)}
                min={0.25}
                max={4}
                step={0.05}
                display={`${clipSpeedRate(clip).toFixed(2)}×`}
                onGestureStart={beginGesture}
                onGestureEnd={endGesture}
                onChange={(v) => updateSelectedClipSpeed(v)}
              />
              <div>
                <p className="mb-2 text-xs font-medium">Atajo CSS (un filtro)</p>
                <p className="mb-2 text-[11px] text-muted">
                  Añade al stack NLE de arriba (Ninguno quita el filtro CSS).
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {CLIP_FILTER_PRESETS.map((p) => {
                    const active = clipFilterId(clip) === p.id;
                    const catalogId =
                      p.id === "contrastBoost"
                        ? "filter-contrast"
                        : p.id === "none"
                          ? null
                          : `filter-${p.id}`;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (!catalogId) {
                            updateSelectedClipFilter("none");
                            return;
                          }
                          addEffectFromCatalog(catalogId);
                        }}
                        className={`rounded border px-2 py-1.5 text-xs ${
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-border text-muted hover:text-foreground"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs font-medium">Mix / transición same-track</p>
                <p className="text-base text-muted">
                  Fade, crossfade, wipe, slide o zoom al final del clip.
                </p>
                <div className="flex flex-wrap gap-1">
                  {TRANSITION_CATALOG.map((opt) => {
                    const current = catalogIdForTransition(clip.transitionOut);
                    const active = current === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateSelectedClipTransitionOut(
                            transitionFromCatalogId(
                              opt.id,
                              clip.transitionOut?.durationSec ?? 0.5,
                            ),
                          )
                        }
                        className={`rounded border px-2 py-1 text-xs ${
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-border text-muted hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {clip.transitionOut ? (
                  <SliderRow
                    label="Duración mix"
                    value={clip.transitionOut.durationSec}
                    min={0.1}
                    max={Math.max(0.5, clip.duration / 2)}
                    step={0.05}
                    display={`${clip.transitionOut.durationSec.toFixed(2)}s`}
                    onGestureStart={beginGesture}
                    onGestureEnd={endGesture}
                    onChange={(v) =>
                      updateSelectedClipTransitionOut({
                        type: clip.transitionOut!.type,
                        durationSec: v,
                        direction: clip.transitionOut!.direction,
                      })
                    }
                  />
                ) : null}
              </div>
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs font-medium">Máscara</p>
                <p className="text-base text-muted">
                  Formas alpha (rect, elipse, redondeado, polígono). Solo preview
                  / Export Studio.
                </p>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: null, label: "Ninguna" },
                      { id: "rect" as const, label: "Rectángulo" },
                      { id: "ellipse" as const, label: "Elipse" },
                      { id: "roundRect" as const, label: "Redondeado" },
                      { id: "polygon" as const, label: "Polígono" },
                    ] as const
                  ).map((opt) => {
                    const current = clip.mask?.kind ?? null;
                    const active = current === opt.id;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setSelectedClipMaskKind(opt.id)}
                        className={`rounded border px-2 py-1 text-xs ${
                          active
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-border text-muted hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedClipMaskKind("polygon", "band")}
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                  >
                    Marco horizontal
                  </button>
                  <button
                    type="button"
                    onClick={() => applyEngravedFramePreset()}
                    className="rounded border border-border px-2 py-1 text-xs text-muted hover:text-foreground"
                  >
                    Marco + grabado
                  </button>
                </div>
                {clip.mask ? (
                  <>
                    <SliderRow
                      label="X"
                      value={clip.mask.x}
                      min={0}
                      max={1}
                      step={0.01}
                      display={`${Math.round(clip.mask.x * 100)}%`}
                      keyframeProperty="maskX"
                      onGestureStart={beginGesture}
                      onGestureEnd={endGesture}
                      onChange={(v) => updateSelectedClipMask({ x: v })}
                    />
                    <SliderRow
                      label="Y"
                      value={clip.mask.y}
                      min={0}
                      max={1}
                      step={0.01}
                      display={`${Math.round(clip.mask.y * 100)}%`}
                      keyframeProperty="maskY"
                      onGestureStart={beginGesture}
                      onGestureEnd={endGesture}
                      onChange={(v) => updateSelectedClipMask({ y: v })}
                    />
                    <SliderRow
                      label="Ancho"
                      value={clip.mask.w}
                      min={0.05}
                      max={1}
                      step={0.01}
                      display={`${Math.round(clip.mask.w * 100)}%`}
                      keyframeProperty="maskW"
                      onGestureStart={beginGesture}
                      onGestureEnd={endGesture}
                      onChange={(v) => updateSelectedClipMask({ w: v })}
                    />
                    <SliderRow
                      label="Alto"
                      value={clip.mask.h}
                      min={0.05}
                      max={1}
                      step={0.01}
                      display={`${Math.round(clip.mask.h * 100)}%`}
                      keyframeProperty="maskH"
                      onGestureStart={beginGesture}
                      onGestureEnd={endGesture}
                      onChange={(v) => updateSelectedClipMask({ h: v })}
                    />
                    {clip.mask.kind === "roundRect" ? (
                      <SliderRow
                        label="Radio"
                        value={clip.mask.cornerRadius ?? 0.15}
                        min={0}
                        max={0.5}
                        step={0.01}
                        display={`${Math.round((clip.mask.cornerRadius ?? 0.15) * 100)}%`}
                        onGestureStart={beginGesture}
                        onGestureEnd={endGesture}
                        onChange={(v) =>
                          updateSelectedClipMask({ cornerRadius: v })
                        }
                      />
                    ) : null}
                    <SliderRow
                      label="Feather"
                      value={clip.mask.feather}
                      min={0}
                      max={1}
                      step={0.01}
                      display={`${Math.round(clip.mask.feather * 100)}%`}
                      keyframeProperty="maskFeather"
                      onGestureStart={beginGesture}
                      onGestureEnd={endGesture}
                      onChange={(v) => updateSelectedClipMask({ feather: v })}
                    />
                    <label className="flex items-center gap-2 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={clip.mask.invert}
                        onChange={(e) =>
                          updateSelectedClipMask({ invert: e.target.checked })
                        }
                      />
                      Invertir
                    </label>
                    {clip.mask.kind === "polygon" && clip.mask.points ? (
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium">Puntos</p>
                        {clip.mask.points.map((p, i) => (
                          <div
                            key={`pt-${i}`}
                            className="flex items-center gap-1 font-mono text-base"
                          >
                            <span className="w-6 text-muted">{i + 1}</span>
                            <input
                              type="number"
                              min={0}
                              max={1}
                              step={0.01}
                              value={Number(p.x.toFixed(3))}
                              onChange={(e) => {
                                const points = clip.mask!.points!.map(
                                  (pt, j) =>
                                    j === i
                                      ? {
                                          ...pt,
                                          x: Number(e.target.value),
                                        }
                                      : pt,
                                );
                                updateSelectedClipMask({ points });
                              }}
                              className="w-16 rounded border border-border bg-panel-elevated px-1 py-0.5"
                            />
                            <input
                              type="number"
                              min={0}
                              max={1}
                              step={0.01}
                              value={Number(p.y.toFixed(3))}
                              onChange={(e) => {
                                const points = clip.mask!.points!.map(
                                  (pt, j) =>
                                    j === i
                                      ? {
                                          ...pt,
                                          y: Number(e.target.value),
                                        }
                                      : pt,
                                );
                                updateSelectedClipMask({ points });
                              }}
                              className="w-16 rounded border border-border bg-panel-elevated px-1 py-0.5"
                            />
                            <button
                              type="button"
                              disabled={(clip.mask?.points?.length ?? 0) <= 3}
                              onClick={() => {
                                const points = clip.mask!.points!.filter(
                                  (_, j) => j !== i,
                                );
                                updateSelectedClipMask({ points });
                              }}
                              className="text-danger disabled:opacity-30"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const pts = clip.mask!.points ?? [];
                            const last = pts[pts.length - 1] ?? {
                              x: 0.5,
                              y: 0.5,
                            };
                            updateSelectedClipMask({
                              points: [
                                ...pts,
                                {
                                  x: Math.min(1, last.x + 0.05),
                                  y: Math.min(1, last.y + 0.05),
                                },
                              ],
                            });
                          }}
                          className="text-xs text-accent hover:underline"
                        >
                          Añadir punto
                        </button>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>
          )
        ) : null}
      </div>
    </aside>
  );
}
