import { apiFetch } from "@/lib/api-fetch";
import { downloadBlob } from "@/lib/openvid/draw-frame";

/** Download a library media asset via the media API. */
export async function downloadMediaAsset(
  assetId: string,
  filename: string,
): Promise<void> {
  const res = await apiFetch(`/api/media/${assetId}`);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  const blob = await res.blob();
  downloadBlob(blob, filename || `media-${assetId}`);
}
