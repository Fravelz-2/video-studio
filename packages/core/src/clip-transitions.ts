import type {
  Clip,
  ClipTransition,
  ClipTransitionDirection,
  ClipTransitionType,
} from "./types";

export type TransitionCatalogEntry = {
  id: string;
  label: string;
  type: ClipTransitionType;
  direction?: ClipTransitionDirection;
};

export const TRANSITION_CATALOG: TransitionCatalogEntry[] = [
  { id: "none", label: "Ninguna", type: "fade" },
  { id: "fade", label: "Fade", type: "fade" },
  { id: "crossfade", label: "Crossfade", type: "crossfade" },
  { id: "wipe-left", label: "Wipe ←", type: "wipe", direction: "left" },
  { id: "wipe-right", label: "Wipe →", type: "wipe", direction: "right" },
  { id: "wipe-up", label: "Wipe ↑", type: "wipe", direction: "up" },
  { id: "wipe-down", label: "Wipe ↓", type: "wipe", direction: "down" },
  { id: "slide-left", label: "Slide ←", type: "slide", direction: "left" },
  { id: "slide-right", label: "Slide →", type: "slide", direction: "right" },
  { id: "slide-up", label: "Slide ↑", type: "slide", direction: "up" },
  { id: "slide-down", label: "Slide ↓", type: "slide", direction: "down" },
  { id: "zoom-in", label: "Zoom in", type: "zoom", direction: "in" },
  { id: "zoom-out", label: "Zoom out", type: "zoom", direction: "out" },
];

export type PlaybackTransition = {
  type: ClipTransitionType;
  progress: number;
  direction?: ClipTransitionDirection;
  role: "out" | "in";
};

export type TransitionGeometry = {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  clipRect?: { x: number; y: number; w: number; h: number };
};

export function transitionNeedsPeek(type: ClipTransitionType): boolean {
  return type !== "fade";
}

export function catalogIdForTransition(
  tr: ClipTransition | null | undefined,
): string {
  if (!tr) return "none";
  if (tr.type === "fade") return "fade";
  if (tr.type === "crossfade") return "crossfade";
  if (tr.direction) return `${tr.type}-${tr.direction}`;
  return tr.type;
}

export function transitionFromCatalogId(
  id: string,
  durationSec: number,
): ClipTransition | null {
  if (id === "none") return null;
  const entry = TRANSITION_CATALOG.find((e) => e.id === id);
  if (!entry || entry.id === "none") return null;
  return {
    type: entry.type,
    durationSec,
    direction: entry.direction,
  };
}

export function transitionProgress(clip: Clip, timelineT: number): number {
  const tr = clip.transitionOut;
  if (!tr || tr.durationSec <= 0) return 0;
  const end = clip.start + clip.duration;
  const startFade = end - tr.durationSec;
  if (timelineT <= startFade) return 0;
  if (timelineT >= end) return 1;
  return Math.max(0, Math.min(1, (timelineT - startFade) / tr.durationSec));
}

export function transitionGeometry(
  type: ClipTransitionType,
  direction: ClipTransitionDirection | undefined,
  progress: number,
  role: "out" | "in",
): TransitionGeometry {
  const p = Math.max(0, Math.min(1, progress));
  if (type === "fade" || type === "crossfade") {
    return {
      opacity: role === "out" ? 1 - p : p,
      translateX: 0,
      translateY: 0,
      scale: 1,
    };
  }
  if (type === "wipe") {
    const dir = direction ?? "left";
    if (role === "in") {
      if (dir === "left") {
        return {
          opacity: 1,
          translateX: 0,
          translateY: 0,
          scale: 1,
          clipRect: { x: 0, y: 0, w: p, h: 1 },
        };
      }
      if (dir === "right") {
        return {
          opacity: 1,
          translateX: 0,
          translateY: 0,
          scale: 1,
          clipRect: { x: 1 - p, y: 0, w: p, h: 1 },
        };
      }
      if (dir === "up") {
        return {
          opacity: 1,
          translateX: 0,
          translateY: 0,
          scale: 1,
          clipRect: { x: 0, y: 0, w: 1, h: p },
        };
      }
      return {
        opacity: 1,
        translateX: 0,
        translateY: 0,
        scale: 1,
        clipRect: { x: 0, y: 1 - p, w: 1, h: p },
      };
    }
    return { opacity: 1, translateX: 0, translateY: 0, scale: 1 };
  }
  if (type === "slide") {
    const dir = direction ?? "left";
    const inv = 1 - p;
    if (role === "in") {
      if (dir === "left") {
        return { opacity: 1, translateX: -inv, translateY: 0, scale: 1 };
      }
      if (dir === "right") {
        return { opacity: 1, translateX: inv, translateY: 0, scale: 1 };
      }
      if (dir === "up") {
        return { opacity: 1, translateX: 0, translateY: -inv, scale: 1 };
      }
      return { opacity: 1, translateX: 0, translateY: inv, scale: 1 };
    }
    if (dir === "left") {
      return { opacity: 1, translateX: p, translateY: 0, scale: 1 };
    }
    if (dir === "right") {
      return { opacity: 1, translateX: -p, translateY: 0, scale: 1 };
    }
    if (dir === "up") {
      return { opacity: 1, translateX: 0, translateY: p, scale: 1 };
    }
    return { opacity: 1, translateX: 0, translateY: -p, scale: 1 };
  }
  // zoom
  if (role === "in") {
    const dir = direction ?? "in";
    if (dir === "out") {
      return {
        opacity: p,
        translateX: 0,
        translateY: 0,
        scale: 1 + (1 - p) * 0.35,
      };
    }
    return {
      opacity: p,
      translateX: 0,
      translateY: 0,
      scale: 0.65 + p * 0.35,
    };
  }
  return {
    opacity: 1 - p * 0.2,
    translateX: 0,
    translateY: 0,
    scale: 1,
  };
}

export function transitionCssStyle(
  geo: TransitionGeometry,
): {
  opacity?: number;
  transform?: string;
  clipPath?: string;
} {
  const parts: string[] = [];
  if (Math.abs(geo.translateX) > 1e-4 || Math.abs(geo.translateY) > 1e-4) {
    parts.push(
      `translate(${geo.translateX * 100}%, ${geo.translateY * 100}%)`,
    );
  }
  if (Math.abs(geo.scale - 1) > 1e-4) {
    parts.push(`scale(${geo.scale})`);
  }
  const style: {
    opacity?: number;
    transform?: string;
    clipPath?: string;
  } = {};
  if (geo.opacity < 1 - 1e-4) style.opacity = geo.opacity;
  if (parts.length) style.transform = parts.join(" ");
  if (geo.clipRect) {
    const r = geo.clipRect;
    const top = r.y * 100;
    const left = r.x * 100;
    const right = Math.max(0, (1 - r.x - r.w) * 100);
    const bottom = Math.max(0, (1 - r.y - r.h) * 100);
    style.clipPath = `inset(${top}% ${right}% ${bottom}% ${left}%)`;
  }
  return style;
}
