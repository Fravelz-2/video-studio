import {
  absoluteFromStorage,
  downloadUserObjectToFile,
  isR2UserMedia,
  uploadFileToUserMedia,
  userExportKey,
} from "@video-studio/db";
import { stat } from "node:fs/promises";
import path from "node:path";

function contentTypeFor(name: string): string {
  if (name.endsWith(".mp4")) return "video/mp4";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".srt")) return "text/plain";
  if (name.endsWith(".json")) return "application/json";
  if (name.endsWith(".zip")) return "application/zip";
  return "application/octet-stream";
}

export async function hydrateAssetFromR2(asset: {
  storagePath: string;
  storageKey: string | null;
}): Promise<void> {
  if (!isR2UserMedia() || !asset.storageKey) return;
  const abs = absoluteFromStorage(asset.storagePath);
  await downloadUserObjectToFile(asset.storageKey, abs);
}

export async function uploadJobArtifactsToR2(opts: {
  ownerId: string;
  jobId: string;
  artifacts: Array<{ path: string }>;
}): Promise<void> {
  if (!isR2UserMedia()) return;
  for (const a of opts.artifacts) {
    const abs = absoluteFromStorage(a.path);
    const name = path.basename(a.path);
    const st = await stat(abs);
    const key = userExportKey(opts.ownerId, opts.jobId, name);
    await uploadFileToUserMedia({
      key,
      absPath: abs,
      contentType: contentTypeFor(name),
      contentLength: st.size,
    });
  }
}
