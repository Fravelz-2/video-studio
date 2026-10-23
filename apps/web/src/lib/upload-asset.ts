import { apiFetch } from "@/lib/api-fetch";
import type { MediaBackend } from "@/lib/upload-asset-mode";

export type { MediaBackend };
export { shouldUseDirectR2Upload } from "@/lib/upload-asset-mode";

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

/** Import a media file via multipart POST /api/assets (local disk). */
export async function uploadProjectAsset(opts: {
  file: File;
  projectId: string;
  mediaBackend?: MediaBackend | string | null;
}): Promise<UploadedAsset> {
  void opts.mediaBackend;
  return uploadViaMultipart(opts.file, opts.projectId);
}
