/**
 * Minimal magic-byte sniff for studio uploads (no external deps).
 */

export type SniffedKind = "video" | "audio" | "image" | "model";

export type SniffResult = {
  ext: string;
  kind: SniffedKind;
  mimeType: string;
};

const EXT_BY_MIME: Record<string, { ext: string; kind: SniffedKind }> = {
  "video/mp4": { ext: ".mp4", kind: "video" },
  "video/webm": { ext: ".webm", kind: "video" },
  "video/quicktime": { ext: ".mov", kind: "video" },
  "audio/mpeg": { ext: ".mp3", kind: "audio" },
  "audio/mp4": { ext: ".m4a", kind: "audio" },
  "audio/wav": { ext: ".wav", kind: "audio" },
  "audio/x-wav": { ext: ".wav", kind: "audio" },
  "audio/webm": { ext: ".webm", kind: "audio" },
  "image/jpeg": { ext: ".jpg", kind: "image" },
  "image/png": { ext: ".png", kind: "image" },
  "image/webp": { ext: ".webp", kind: "image" },
  "model/gltf-binary": { ext: ".glb", kind: "model" },
  "model/gltf+json": { ext: ".gltf", kind: "model" },
};

const EXT_FALLBACK: Record<string, { mime: string; kind: SniffedKind }> = {
  ".mp4": { mime: "video/mp4", kind: "video" },
  ".webm": { mime: "video/webm", kind: "video" },
  ".mov": { mime: "video/quicktime", kind: "video" },
  ".mp3": { mime: "audio/mpeg", kind: "audio" },
  ".m4a": { mime: "audio/mp4", kind: "audio" },
  ".wav": { mime: "audio/wav", kind: "audio" },
  ".jpg": { mime: "image/jpeg", kind: "image" },
  ".jpeg": { mime: "image/jpeg", kind: "image" },
  ".png": { mime: "image/png", kind: "image" },
  ".webp": { mime: "image/webp", kind: "image" },
  ".glb": { mime: "model/gltf-binary", kind: "model" },
  ".gltf": { mime: "model/gltf+json", kind: "model" },
};

/** Allowlisted filename + MIME for local POST and R2 sign. */
export function claimUploadMeta(
  filename: string,
  mimeType?: string,
): SniffResult | null {
  const ext = filename.includes(".")
    ? `.${filename.split(".").pop()!.toLowerCase()}`
    : "";
  if (ext === ".glb" || ext === ".gltf") {
    const byExt = EXT_FALLBACK[ext];
    return { ext, kind: byExt.kind, mimeType: byExt.mime };
  }
  const mime = mimeType?.trim() ?? "";
  const byMime = EXT_BY_MIME[mime];
  if (byMime) {
    return { ...byMime, mimeType: mime };
  }
  const byExt = EXT_FALLBACK[ext];
  if (byExt) {
    return { ext, kind: byExt.kind, mimeType: byExt.mime };
  }
  return null;
}

function hasPrefix(buf: Buffer, bytes: number[]): boolean {
  if (buf.length < bytes.length) return false;
  return bytes.every((b, i) => buf[i] === b);
}

function asciiAt(buf: Buffer, offset: number, s: string): boolean {
  if (buf.length < offset + s.length) return false;
  for (let i = 0; i < s.length; i++) {
    if (buf[offset + i] !== s.charCodeAt(i)) return false;
  }
  return true;
}

/** Return sniffed type or null if unrecognized. */
export function sniffMediaBuffer(buf: Buffer): SniffResult | null {
  if (buf.length < 12) return null;

  // PNG
  if (hasPrefix(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ext: ".png", kind: "image", mimeType: "image/png" };
  }
  // JPEG
  if (hasPrefix(buf, [0xff, 0xd8, 0xff])) {
    return { ext: ".jpg", kind: "image", mimeType: "image/jpeg" };
  }
  // WEBP: RIFF....WEBP
  if (asciiAt(buf, 0, "RIFF") && asciiAt(buf, 8, "WEBP")) {
    return { ext: ".webp", kind: "image", mimeType: "image/webp" };
  }
  // WAV: RIFF....WAVE
  if (asciiAt(buf, 0, "RIFF") && asciiAt(buf, 8, "WAVE")) {
    return { ext: ".wav", kind: "audio", mimeType: "audio/wav" };
  }
  // WebM / Matroska EBML
  if (hasPrefix(buf, [0x1a, 0x45, 0xdf, 0xa3])) {
    return { ext: ".webm", kind: "video", mimeType: "video/webm" };
  }
  // MP3 ID3 or frame sync
  if (asciiAt(buf, 0, "ID3") || (buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0)) {
    return { ext: ".mp3", kind: "audio", mimeType: "audio/mpeg" };
  }
  // ISO BMFF (mp4/mov/m4a): ....ftyp
  if (asciiAt(buf, 4, "ftyp")) {
    const brand = buf.subarray(8, 12).toString("ascii");
    if (
      brand.startsWith("M4A") ||
      brand.startsWith("mp4a") ||
      brand === "M4B " ||
      brand === "M4P "
    ) {
      return { ext: ".m4a", kind: "audio", mimeType: "audio/mp4" };
    }
    if (
      brand.startsWith("qt") ||
      brand === "havc" ||
      brand.startsWith("moov")
    ) {
      return { ext: ".mov", kind: "video", mimeType: "video/quicktime" };
    }
    return { ext: ".mp4", kind: "video", mimeType: "video/mp4" };
  }
  // GLB binary glTF
  if (asciiAt(buf, 0, "glTF")) {
    return { ext: ".glb", kind: "model", mimeType: "model/gltf-binary" };
  }
  // glTF JSON
  const head = buf.subarray(0, Math.min(64, buf.length)).toString("utf8").trimStart();
  if (head.startsWith("{") && head.includes('"asset"')) {
    return { ext: ".gltf", kind: "model", mimeType: "model/gltf+json" };
  }

  return null;
}

/**
 * Client-claimed meta must agree with sniffed bytes.
 * Returns sniffed result when compatible; null when mismatch/unknown.
 */
export function reconcileUploadMeta(
  claimed: { ext: string; kind: SniffedKind; mimeType: string },
  buf: Buffer,
): SniffResult | null {
  const sniffed = sniffMediaBuffer(buf);
  if (!sniffed) return null;

  // Same family: allow claimed MIME/ext if kinds match and ext family is compatible
  if (sniffed.kind !== claimed.kind) return null;

  const claimedExt = claimed.ext.toLowerCase();
  const okExts: Record<string, string[]> = {
    ".mp4": [".mp4", ".mov", ".m4a"],
    ".mov": [".mp4", ".mov"],
    ".m4a": [".m4a", ".mp4"],
    ".webm": [".webm"],
    ".mp3": [".mp3"],
    ".wav": [".wav"],
    ".jpg": [".jpg", ".jpeg"],
    ".png": [".png"],
    ".webp": [".webp"],
    ".glb": [".glb"],
    ".gltf": [".gltf"],
  };
  const allowed = okExts[sniffed.ext] ?? [sniffed.ext];
  if (!allowed.includes(claimedExt) && claimedExt !== sniffed.ext) {
    // Prefer sniffed extension when claim disagrees (e.g. .mp4 that is actually png → fail)
    if (claimed.kind === sniffed.kind && claimedExt === sniffed.ext) {
      return sniffed;
    }
    // PNG renamed to .mp4: claimed kind video, sniffed image → already failed kind check
    // Same kind but wrong container: reject
    if (!allowed.includes(claimedExt)) return null;
  }

  // Prefer sniffed truth for storage ext/mime
  return sniffed;
}
