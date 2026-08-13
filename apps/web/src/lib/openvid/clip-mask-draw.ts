import type { ClipMask } from "@video-studio/core";

/** Apply a geometric alpha mask in place on a canvas that contains only the media layer. */
export function applyClipMaskToCanvas(
  ctx: CanvasRenderingContext2D,
  mask: ClipMask,
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  if (w < 1 || h < 1) return;

  const maskC = document.createElement("canvas");
  maskC.width = w;
  maskC.height = h;
  const mctx = maskC.getContext("2d");
  if (!mctx) return;

  const sx = mask.x * w;
  const sy = mask.y * h;
  const sw = Math.max(1, mask.w * w);
  const sh = Math.max(1, mask.h * h);
  const featherPx = mask.feather * Math.min(sw, sh) * 0.5;

  mctx.fillStyle = "#fff";
  if (mask.kind === "ellipse") {
    mctx.beginPath();
    mctx.ellipse(sx + sw / 2, sy + sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2);
    mctx.fill();
  } else {
    mctx.fillRect(sx, sy, sw, sh);
  }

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

  if (mask.invert) {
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
