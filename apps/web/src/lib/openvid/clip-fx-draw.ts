import type { ClipFxOverlay } from "@video-studio/core";

export type FxRect = { x: number; y: number; w: number; h: number };

let grainTile: HTMLCanvasElement | null = null;

function getGrainTile(): HTMLCanvasElement {
  if (grainTile) return grainTile;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(Math.random() * 256);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  grainTile = c;
  return c;
}

function applyVignette(
  ctx: CanvasRenderingContext2D,
  rect: FxRect,
  overlay: ClipFxOverlay,
): void {
  const amount = Math.max(0, Math.min(1, overlay.amount));
  if (amount <= 0) return;
  const softness = Math.max(0.05, Math.min(1, overlay.softness ?? 0.45));
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const outer = Math.hypot(rect.w, rect.h) / 2;
  const inner = outer * (1 - amount) * (0.35 + softness * 0.65);
  const g = ctx.createRadialGradient(cx, cy, Math.max(0, inner), cx, cy, outer);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${0.25 + amount * 0.75})`);
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}

function applyGrain(
  ctx: CanvasRenderingContext2D,
  rect: FxRect,
  overlay: ClipFxOverlay,
): void {
  const amount = Math.max(0, Math.min(1, overlay.amount));
  if (amount <= 0) return;
  ctx.save();
  ctx.globalAlpha = amount * 0.28;
  ctx.globalCompositeOperation = "overlay";
  const tile = getGrainTile();
  ctx.drawImage(tile, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}

function applyGlow(
  ctx: CanvasRenderingContext2D,
  rect: FxRect,
  overlay: ClipFxOverlay,
  source?: CanvasImageSource,
): void {
  const amount = Math.max(0, Math.min(1, overlay.amount));
  if (amount <= 0 || rect.w < 2 || rect.h < 2) return;
  const off = document.createElement("canvas");
  off.width = Math.max(1, Math.round(rect.w));
  off.height = Math.max(1, Math.round(rect.h));
  const octx = off.getContext("2d");
  if (!octx) return;
  if (source) {
    octx.drawImage(source, 0, 0, off.width, off.height);
  } else {
    octx.drawImage(
      ctx.canvas,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      0,
      0,
      off.width,
      off.height,
    );
  }
  ctx.save();
  ctx.filter = `blur(${Math.max(2, amount * 16)}px)`;
  ctx.globalAlpha = Math.min(1, amount * 0.8);
  ctx.globalCompositeOperation = "screen";
  ctx.drawImage(off, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}

function applySharpen(
  ctx: CanvasRenderingContext2D,
  rect: FxRect,
  overlay: ClipFxOverlay,
): void {
  const amount = Math.max(0, Math.min(1, overlay.amount));
  if (amount <= 0 || rect.w < 3 || rect.h < 3) return;
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const w = Math.min(ctx.canvas.width - x, Math.floor(rect.w));
  const h = Math.min(ctx.canvas.height - y, Math.floor(rect.h));
  if (w < 3 || h < 3) return;
  let src: ImageData;
  try {
    src = ctx.getImageData(x, y, w, h);
  } catch {
    return;
  }
  const out = ctx.createImageData(w, h);
  const a = amount * 0.55;
  const center = 1 + 4 * a;
  const d = src.data;
  const o = out.data;
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const i = (row * w + col) * 4;
      if (row === 0 || col === 0 || row === h - 1 || col === w - 1) {
        o[i] = d[i]!;
        o[i + 1] = d[i + 1]!;
        o[i + 2] = d[i + 2]!;
        o[i + 3] = d[i + 3]!;
        continue;
      }
      const up = i - w * 4;
      const down = i + w * 4;
      const left = i - 4;
      const right = i + 4;
      for (let c = 0; c < 3; c++) {
        const v =
          d[i + c]! * center -
          d[up + c]! * a -
          d[down + c]! * a -
          d[left + c]! * a -
          d[right + c]! * a;
        o[i + c] = Math.max(0, Math.min(255, v));
      }
      o[i + 3] = d[i + 3]!;
    }
  }
  ctx.putImageData(out, x, y);
}

function applyDuotone(
  ctx: CanvasRenderingContext2D,
  rect: FxRect,
  overlay: ClipFxOverlay,
): void {
  const amount = Math.max(0, Math.min(1, overlay.amount));
  if (amount <= 0) return;
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const w = Math.min(ctx.canvas.width - x, Math.floor(rect.w));
  const h = Math.min(ctx.canvas.height - y, Math.floor(rect.h));
  if (w < 2 || h < 2) return;
  let src: ImageData;
  try {
    src = ctx.getImageData(x, y, w, h);
  } catch {
    return;
  }
  // Navy / cream (Alight-style engraved look)
  const shadow = { r: 10, g: 22, b: 40 };
  const highlight = { r: 243, g: 239, b: 230 };
  const d = src.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255;
    const tr = shadow.r + (highlight.r - shadow.r) * lum;
    const tg = shadow.g + (highlight.g - shadow.g) * lum;
    const tb = shadow.b + (highlight.b - shadow.b) * lum;
    d[i] = Math.round(d[i]! * (1 - amount) + tr * amount);
    d[i + 1] = Math.round(d[i + 1]! * (1 - amount) + tg * amount);
    d[i + 2] = Math.round(d[i + 2]! * (1 - amount) + tb * amount);
  }
  ctx.putImageData(src, x, y);
}

function applyHatch(
  ctx: CanvasRenderingContext2D,
  rect: FxRect,
  overlay: ClipFxOverlay,
): void {
  const amount = Math.max(0, Math.min(1, overlay.amount));
  if (amount <= 0) return;
  const density = Math.max(0.05, Math.min(1, overlay.softness ?? 0.45));
  const spacing = Math.max(2, Math.round(10 - density * 7));
  const x = rect.x;
  const y = rect.y;
  const w = rect.w;
  const h = rect.h;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = `rgba(10, 22, 40, ${0.25 + amount * 0.65})`;
  ctx.lineWidth = Math.max(1, 1 + amount);
  const diag = Math.hypot(w, h);
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((-35 * Math.PI) / 180);
  for (let i = -diag; i <= diag; i += spacing) {
    ctx.beginPath();
    ctx.moveTo(i, -diag);
    ctx.lineTo(i, diag);
    ctx.stroke();
  }
  ctx.restore();
}

/** Post-draw overlays. Call after the media pixels are already in `rect`. */
export function applyClipFxOverlays(
  ctx: CanvasRenderingContext2D,
  rect: FxRect,
  overlays: ClipFxOverlay[],
  source?: CanvasImageSource,
): void {
  if (!overlays.length) return;
  // Duotone/hatch first so vignette/grain still sit on top of the stylize.
  const ordered = [
    ...overlays.filter((o) => o.kind === "duotone" || o.kind === "hatch"),
    ...overlays.filter((o) => o.kind !== "duotone" && o.kind !== "hatch"),
  ];
  for (const overlay of ordered) {
    if (overlay.kind === "duotone") applyDuotone(ctx, rect, overlay);
    else if (overlay.kind === "hatch") applyHatch(ctx, rect, overlay);
    else if (overlay.kind === "vignette") applyVignette(ctx, rect, overlay);
    else if (overlay.kind === "grain") applyGrain(ctx, rect, overlay);
    else if (overlay.kind === "glow") applyGlow(ctx, rect, overlay, source);
    else if (overlay.kind === "sharpen") applySharpen(ctx, rect, overlay);
  }
}
