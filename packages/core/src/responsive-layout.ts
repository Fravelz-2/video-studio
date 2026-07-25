/** Design units are defined at this composition height (px). */

export const COMPOSITION_REF_HEIGHT = 1080;

export function scaleDesignPx(
  designPx: number,
  frameHeightPx: number,
  refHeightPx: number = COMPOSITION_REF_HEIGHT,
): number {
  if (
    !Number.isFinite(designPx) ||
    !Number.isFinite(frameHeightPx) ||
    frameHeightPx <= 0
  ) {
    return Math.max(0, designPx || 0);
  }
  return designPx * (frameHeightPx / refHeightPx);
}

export function resolveTextFontPx(
  fontSize: number,
  frameHeightPx: number,
): number {
  return Math.max(1, scaleDesignPx(fontSize, frameHeightPx));
}

export type MockupChromeKind = "none" | "phone" | "window" | "outline";

export function mockupChromeKind(mockup2dId: string): MockupChromeKind {
  if (mockup2dId === "iphone-slim" || mockup2dId === "s24-ultra") return "phone";
  if (
    mockup2dId === "macos" ||
    mockup2dId === "chrome" ||
    mockup2dId === "vscode"
  ) {
    return "window";
  }
  if (mockup2dId === "outline") return "outline";
  return "none";
}

export function resolveMockupMetrics(
  frameW: number,
  frameH: number,
  kind: MockupChromeKind,
): {
  bezel: number;
  radius: number;
  chromeH: number;
  notchW: number;
  notchH: number;
} {
  const minSide = Math.max(1, Math.min(frameW, frameH));
  if (kind === "none") {
    return { bezel: 0, radius: 0, chromeH: 0, notchW: 0, notchH: 0 };
  }
  const bezelFrac =
    kind === "phone" ? 0.045 : kind === "outline" ? 0.02 : 0.028;
  const radiusFrac =
    kind === "phone" ? 0.08 : kind === "outline" ? 0.04 : 0.025;
  const chromeFrac = kind === "window" ? 0.05 : 0;
  const bezel = minSide * bezelFrac;
  return {
    bezel,
    radius: minSide * radiusFrac,
    chromeH: frameH * chromeFrac,
    notchW: frameW * 0.28,
    notchH: minSide * 0.035,
  };
}
