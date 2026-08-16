import { apiFetch } from "@/lib/api-fetch";
import {
  shouldUseDirectR2Upload,
  type MediaBackend,
} from "@/lib/upload-asset-mode";

export type { MediaBackend };
export { shouldUseDirectR2Upload };

type SignResponse = {
  assetId: string;
  storageKey: string;
  storagePath: string;
  uploadUrl: string;
};

type UploadedAsset = {
  id: string;
  kind: "video" | "audio" | "image";
  originalName: string;
  mimeType: string;
  bytes: number;
  probe?: {
    durationSec: number | null;
    width: number | null;
    height: number | null;
    fps: number | null;
    videoCodec: string | null;
    audioCodec: string | null;
  };
};

function kindFromMime(mime: string): "video" | "audio" | "image" {
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("image/")) return "image";
  return "video";
}

async function uploadViaMultipart(
  file: File,
  projectId: string,
): Promise<UploadedAsset> {
  const fd = new FormData();
  fd.set("file", file);
  fd.set("projectId", projectId);
  const res = await apiFetch("/api/assets", { method: "POST", body: fd });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      err?.error ?? `No se pudo importar el archivo (${res.status})`,
    );
  }
  const data = (await res.json()) as { asset: UploadedAsset };
  return data.asset;
}

async function uploadViaR2(
  file: File,
  projectId: string,
): Promise<UploadedAsset> {
  const kind = kindFromMime(file.type || "application/octet-stream");
  const signRes = await apiFetch("/api/assets/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      bytes: file.size,
    }),
  });
  if (!signRes.ok) {
    const err = (await signRes.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      err?.error ?? `No se pudo firmar upload R2 (${signRes.status})`,
    );
  }
  const signed = (await signRes.json()) as SignResponse;
  const put = await fetch(signed.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
    },
    body: file,
  });
  if (!put.ok) {
    throw new Error(`PUT a R2 falló (${put.status})`);
  }
  const completeRes = await apiFetch("/api/assets/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      assetId: signed.assetId,
      storageKey: signed.storageKey,
      storagePath: signed.storagePath,
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      kind,
      bytes: file.size,
      projectId,
    }),
  });
  if (!completeRes.ok) {
    const err = (await completeRes.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      err?.error ?? `No se pudo completar upload R2 (${completeRes.status})`,
    );
  }
  const data = (await completeRes.json()) as { asset: UploadedAsset };
  return data.asset;
}

/**
 * Import a media file: direct R2 (sign → PUT → complete) when cloud,
 * otherwise multipart POST /api/assets (local / Vercel-safe fallback).
 */
export async function uploadProjectAsset(opts: {
  file: File;
  projectId: string;
  mediaBackend?: MediaBackend | string | null;
}): Promise<UploadedAsset> {
  if (shouldUseDirectR2Upload(opts.mediaBackend)) {
    return uploadViaR2(opts.file, opts.projectId);
  }
  return uploadViaMultipart(opts.file, opts.projectId);
}
