/**
 * Rasterize a photo document (base + crop + grade + texts) to a Blob.
 */
import {
  adjustCrop,
  fitCoverCrop,
  gradeFilterCss,
  outputSizeForPreset,
  type NormRect,
  type PhotoPresetId,
} from "@video-studio/core";

export type PhotoTextOverlay = {
  id: string;
  text: string;
  /** Normalized center 0–1 in output space. */
  x: number;
  y: number;
  fontSize: number;
  color: string;
  fontWeight: number;
};

export type PhotoGrade = {
  brightness: number;
  contrast: number;
  saturation: number;
};

export type PhotoRenderInput = {
  image: HTMLImageElement | HTMLCanvasElement;
  naturalW: number;
  naturalH: number;
  presetId: PhotoPresetId;
  projectSize?: { width: number; height: number } | null;
  customSize?: { width: number; height: number } | null;
  /** When set, used instead of cover+zoom. */
  crop?: NormRect | null;
  zoom: number;
  panX: number;
  panY: number;
  grade: PhotoGrade;
  texts: PhotoTextOverlay[];
  mimeType: "image/jpeg" | "image/png";
  qualityJpeg?: number;
};

export function resolvePhotoCrop(input: {
  naturalW: number;
  naturalH: number;
  outW: number;
  outH: number;
  crop?: NormRect | null;
  zoom: number;
  panX: number;
  panY: number;
}): NormRect {
  if (input.crop) return input.crop;
  const base = fitCoverCrop(
    input.naturalW,
    input.naturalH,
    input.outW / input.outH,
  );
  return adjustCrop(base, input.zoom, input.panX, input.panY);
}

export async function renderPhotoBlob(
  input: PhotoRenderInput,
): Promise<Blob> {
  const size = outputSizeForPreset(
    input.presetId,
    input.projectSize,
    input.customSize,
  );
  const outW = size.width;
  const outH = size.height;
  const crop = resolvePhotoCrop({
    naturalW: input.naturalW,
    naturalH: input.naturalH,
    outW,
    outH,
    crop: input.crop,
    zoom: input.zoom,
    panX: input.panX,
    panY: input.panY,
  });

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D no disponible");

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, outW, outH);

  const sx = crop.x * input.naturalW;
  const sy = crop.y * input.naturalH;
  const sw = crop.w * input.naturalW;
  const sh = crop.h * input.naturalH;

  ctx.save();
  ctx.filter = gradeFilterCss(input.grade);
  ctx.drawImage(input.image, sx, sy, sw, sh, 0, 0, outW, outH);
  ctx.restore();

  for (const t of input.texts) {
    if (!t.text.trim()) continue;
    const px = t.x * outW;
    const py = t.y * outH;
    ctx.save();
    ctx.fillStyle = t.color || "#ffffff";
    ctx.font = `${t.fontWeight || 700} ${t.fontSize}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fillText(t.text, px, py, outW * 0.92);
    ctx.restore();
  }

  const mime = input.mimeType;
  const q = input.qualityJpeg ?? 0.92;
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("No se pudo exportar la imagen"));
        else resolve(blob);
      },
      mime,
      mime === "image/jpeg" ? q : undefined,
    );
  });
}
