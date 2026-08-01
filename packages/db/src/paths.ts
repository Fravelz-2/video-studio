import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
/** Monorepo root (packages/db/src -> ../../..) */
export const REPO_ROOT = path.resolve(here, "../../..");

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export class UnsafeStoragePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeStoragePathError";
  }
}

export function getStorageRoot(): string {
  if (process.env.VERCEL) {
    return "/tmp/video-studio-storage";
  }
  const raw = process.env.STORAGE_ROOT ?? "./storage";
  return path.isAbsolute(raw) ? raw : path.resolve(REPO_ROOT, raw);
}

/** Reject path segments that could escape storage (ids, job/asset keys). */
export function assertSafeId(id: string): string {
  if (!SAFE_ID_RE.test(id)) {
    throw new UnsafeStoragePathError(`unsafe id: ${id}`);
  }
  return id;
}

/**
 * Resolve path parts under the storage root. Throws if the result escapes.
 */
export function resolveUnderStorage(...parts: string[]): string {
  const root = path.resolve(getStorageRoot());
  const resolved = path.resolve(root, ...parts);
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (resolved !== root && !resolved.startsWith(prefix)) {
    throw new UnsafeStoragePathError(`path escapes storage: ${resolved}`);
  }
  return resolved;
}

export function uploadsDir(assetId: string): string {
  return resolveUnderStorage("uploads", assertSafeId(assetId));
}

/** Per-asset timeline preview artifacts (waveform / filmstrip). */
export function assetTimelineDir(assetId: string): string {
  return resolveUnderStorage("uploads", assertSafeId(assetId), "timeline");
}

export function timelinePreviewRelPaths(assetId: string): {
  dir: string;
  waveform: string;
  filmstrip: string;
} {
  const id = assertSafeId(assetId);
  const dir = `uploads/${id}/timeline`;
  return {
    dir,
    waveform: `${dir}/waveform.png`,
    filmstrip: `${dir}/filmstrip.jpg`,
  };
}

export function exportsDir(jobId: string): string {
  return resolveUnderStorage("exports", assertSafeId(jobId));
}

export function thumbsDir(jobId: string): string {
  return resolveUnderStorage("thumbs", assertSafeId(jobId));
}

/** Project/template cover frame (YouTube Shorts–style poster). */
export function projectPosterRelPath(projectId: string): string {
  return `posters/projects/${assertSafeId(projectId)}/cover.jpg`;
}

export function templatePosterRelPath(templateId: string): string {
  return `posters/templates/${assertSafeId(templateId)}/cover.jpg`;
}

export function projectPosterDir(projectId: string): string {
  return resolveUnderStorage("posters", "projects", assertSafeId(projectId));
}

export function templatePosterDir(templateId: string): string {
  return resolveUnderStorage("posters", "templates", assertSafeId(templateId));
}

export function tmpDir(jobId: string): string {
  return resolveUnderStorage("tmp", assertSafeId(jobId));
}

export function modelsDir(): string {
  return resolveUnderStorage("models");
}

export function musicDir(): string {
  return resolveUnderStorage("music");
}

export function logsPath(): string {
  return resolveUnderStorage("logs", "jobs.jsonl");
}

/**
 * Resolve a storage-relative path. Absolute inputs are only accepted if they
 * already lie under the storage root.
 */
export function absoluteFromStorage(relOrAbs: string): string {
  const root = path.resolve(getStorageRoot());
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;

  if (path.isAbsolute(relOrAbs)) {
    const resolved = path.resolve(relOrAbs);
    if (resolved !== root && !resolved.startsWith(prefix)) {
      throw new UnsafeStoragePathError(
        `absolute path outside storage: ${relOrAbs}`,
      );
    }
    return resolved;
  }

  // Disallow absolute-looking or traversal tricks in relative form
  const normalized = path.normalize(relOrAbs);
  if (normalized.startsWith("..") || path.isAbsolute(normalized)) {
    throw new UnsafeStoragePathError(`unsafe relative path: ${relOrAbs}`);
  }
  return resolveUnderStorage(normalized);
}

export function relativeToStorage(absPath: string): string {
  const abs = absoluteFromStorage(
    path.isAbsolute(absPath) ? absPath : path.resolve(absPath),
  );
  return path.relative(getStorageRoot(), abs);
}
