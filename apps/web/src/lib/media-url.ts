/**
 * URLs for <img>/<video> that cannot send Authorization headers.
 * Middleware accepts the same secret via ?token= for these GETs.
 */

function studioToken(): string | undefined {
  const token = process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY?.trim();
  return token || undefined;
}

/** Append ?token= for /api/* URLs used as media element src. */
export function withStudioMediaToken(url: string): string {
  if (!url.startsWith("/api/")) return url;
  const token = studioToken();
  if (!token) return url;
  try {
    const u = new URL(url, "http://local.invalid");
    if (!u.searchParams.has("token")) {
      u.searchParams.set("token", token);
    }
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}token=${encodeURIComponent(token)}`;
  }
}

export function mediaApiUrl(assetId: string): string {
  return withStudioMediaToken(`/api/media/${assetId}`);
}

/** Preview URL for a shared library file (`path` = relative under RESOURCES_ROOT / R2 key). */
export function libraryFileUrl(relPath: string): string {
  const q = new URLSearchParams({ path: relPath });
  return withStudioMediaToken(`/api/library/file?${q.toString()}`);
}

const EXPORT_NAME_RE = /^[a-zA-Z0-9._-]+$/;

/** Authenticated download URL for a job export artifact (`<a href>`). */
export function exportApiUrl(jobId: string, name: string): string {
  if (!jobId || jobId.includes("/") || jobId.includes("..")) {
    throw new Error("invalid export job id");
  }
  if (!EXPORT_NAME_RE.test(name)) {
    throw new Error("invalid export name");
  }
  return withStudioMediaToken(`/api/exports/${jobId}/${name}`);
}
