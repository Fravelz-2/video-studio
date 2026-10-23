import {
  normalizeClipMask,
  type ClipMask,
} from "@video-studio/core";

/** Stroke the mask outline into an existing path (does not begin/fill). */
export function addClipMaskPath(
  ctx: CanvasRenderingContext2D,
  mask: ClipMask,
  w: number,
  h: number,
): void {
  const m = normalizeClipMask(mask);
  const sx = m.x * w;
  const sy = m.y * h;
  const sw = Math.max(1, m.w * w);
  const sh = Math.max(1, m.h * h);

  if (m.kind === "ellipse") {
    ctx.ellipse(sx + sw / 2, sy + sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2);
    return;
  }

  if (m.kind === "polygon" && m.points && m.points.length >= 3) {
    const first = m.points[0];
    ctx.moveTo(first.x * w, first.y * h);
    for (let i = 1; i < m.points.length; i++) {
      ctx.lineTo(m.points[i].x * w, m.points[i].y * h);
    }
    ctx.closePath();
    return;
  }

  if (m.kind === "roundRect") {
    const r = Math.min(
      sw / 2,
      sh / 2,
      (m.cornerRadius ?? 0.15) * Math.min(sw, sh),
    );
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(sx, sy, sw, sh, r);
    } else {
      // Fallback path for older engines
      ctx.moveTo(sx + r, sy);
      ctx.lineTo(sx + sw - r, sy);
      ctx.quadraticCurveTo(sx + sw, sy, sx + sw, sy + r);
      ctx.lineTo(sx + sw, sy + sh - r);
      ctx.quadraticCurveTo(sx + sw, sy + sh, sx + sw - r, sy + sh);
      ctx.lineTo(sx + r, sy + sh);
      ctx.quadraticCurveTo(sx, sy + sh, sx, sy + sh - r);
      ctx.lineTo(sx, sy + r);
      ctx.quadraticCurveTo(sx, sy, sx + r, sy);
      ctx.closePath();
    }
    return;
  }

  ctx.rect(sx, sy, sw, sh);
}

/** Apply a geometric alpha mask in place on a canvas that contains only the media layer. */
export function applyClipMaskToCanvas(
  ctx: CanvasRenderingContext2D,
  mask: ClipMask,
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  if (w < 1 || h < 1) return;

  const m = normalizeClipMask(mask);
  const maskC = document.createElement("canvas");
  maskC.width = w;
  maskC.height = h;
  const mctx = maskC.getContext("2d");
  if (!mctx) return;

  const featherPx =
    m.feather * Math.min(Math.max(1, m.w * w), Math.max(1, m.h * h)) * 0.5;

  mctx.fillStyle = "#fff";
  mctx.beginPath();
  addClipMaskPath(mctx, m, w, h);
  mctx.fill();

  if (featherPx > 0.5) {
    const blurC = document.createElement("canvas");
    blurC.width = w;
    blurC.height = h;
    const bctx = blurC.getContext("2d");
    if (bctx) {
      bctx.filter = `blur(${featherPx}px)`;
      bctx.drawImage(maskC, 0, 0);
      mctx.clearRect(0, 0, w, h);
      mctx.drawImage(blurC, 0, 0);
    }
  }

  if (m.invert) {
    mctx.globalCompositeOperation = "xor";
    mctx.fillStyle = "#fff";
    mctx.fillRect(0, 0, w, h);
    mctx.globalCompositeOperation = "source-over";
  }

  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(maskC, 0, 0);
  ctx.restore();
}
