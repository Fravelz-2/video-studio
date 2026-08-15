import { createReadStream, existsSync } from "node:fs";
import { homedir } from "node:os";
import { access, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { REPO_ROOT, UnsafeStoragePathError } from "./paths";
import {
  createLibraryR2Client as createR2Client,
  isR2Configured,
} from "./r2-client";

export type LibraryKind = "video" | "audio" | "image";

export type LibrarySectionId = "audio" | "fondos" | "overlays" | "green";

export type LibrarySection = {
  id: LibrarySectionId;
  label: string;
  category: string;
  kinds: LibraryKind[];
};

export type LibraryItem = {
  relPath: string;
  name: string;
  category: string;
  /** Second path segment when present; null for files directly under category. */
  subcategory: string | null;
  kind: LibraryKind;
  bytes: number;
  source: "local" | "r2";
};

export type LibraryListResult = {
  source: "local" | "r2" | "none";
  root: string | null;
  categories: string[];
  sections: LibrarySection[];
  items: LibraryItem[];
  tip?: string;
};

/** Fixed CapCut-lite sections mapped from top-level resource folders. */
export const LIBRARY_SECTIONS: readonly LibrarySection[] = [
  {
    id: "audio",
    label: "Audio",
    category: "Efectos de Sonidos",
    kinds: ["audio"],
  },
  {
    id: "fondos",
    label: "Fondos",
    category: "Fondos",
    kinds: ["video", "image"],
  },
  {
    id: "overlays",
    label: "Overlays",
    category: "Plantillas",
    kinds: ["video", "image"],
  },
  {
    id: "green",
    label: "Pantalla verde",
    category: "Pantalla verde",
    kinds: ["video", "image"],
  },
] as const;

const SUBCATEGORY_LABELS: Record<string, string> = {
  click: "Click",
  typing_: "Typing",
  pop: "Pop",
};

/**
 * Parse category + subcategory from a library relative path.
 * `Efectos de Sonidos/click/Click 01.mp3` → category=Efectos…, subcategory=click
 * `Fondos/foo.mp4` → subcategory=null
 */
export function parseLibraryRelPath(relPath: string): {
  category: string;
  subcategory: string | null;
  name: string;
} {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const parts = normalized.split("/").filter(Boolean);
  const name = parts[parts.length - 1] || normalized;
  const category = parts[0] || "otros";
  // File directly under category: [cat, file]
  // File under subcategory: [cat, sub, ..., file]
  const subcategory =
    parts.length >= 3 ? parts[1]! : null;
  return { category, subcategory, name };
}

/** Display label for a subcategory folder name (UI only). */
export function subcategoryDisplayLabel(subcategory: string): string {
  const mapped = SUBCATEGORY_LABELS[subcategory];
  if (mapped) return mapped;
  return subcategory
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function sectionIdForCategory(category: string): LibrarySectionId | null {
  const found = LIBRARY_SECTIONS.find((s) => s.category === category);
  return found?.id ?? null;
}

function buildSectionsForItems(items: LibraryItem[]): LibrarySection[] {
  const present = new Set(items.map((i) => i.category));
  return LIBRARY_SECTIONS.filter((s) => present.has(s.category));
}

function emptyListResult(
  partial: Omit<LibraryListResult, "sections" | "categories" | "items"> & {
    tip?: string;
  },
): LibraryListResult {
  return {
    ...partial,
    categories: [],
    sections: [],
    items: [],
  };
}

const MEDIA_EXT: Record<string, LibraryKind> = {
  ".wav": "audio",
  ".mp3": "audio",
  ".m4a": "audio",
  ".aac": "audio",
  ".mp4": "video",
  ".mov": "video",
  ".webm": "video",
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".webp": "image",
};

const MIME_BY_EXT: Record<string, string> = {
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export function kindFromExt(ext: string): LibraryKind | null {
  return MEDIA_EXT[ext.toLowerCase()] ?? null;
}

export function mimeFromExt(ext: string): string {
  return MIME_BY_EXT[ext.toLowerCase()] ?? "application/octet-stream";
}

export function getResourcesRoot(): string {
  const raw =
    process.env.RESOURCES_ROOT?.trim() ||
    path.join(homedir(), "Videos", "recursos");
  return path.isAbsolute(raw) ? raw : path.resolve(REPO_ROOT, raw);
}

/**
 * Normalize and resolve a relative library path under RESOURCES_ROOT.
 * Rejects absolute paths and `..` traversal.
 */
export function resolveUnderResources(relPath: string): string {
  const root = path.resolve(getResourcesRoot());
  const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("\0")) {
    throw new UnsafeStoragePathError("empty library path");
  }
  const parts = normalized.split("/").filter(Boolean);
  if (parts.some((p) => p === ".." || p === ".")) {
    throw new UnsafeStoragePathError(`unsafe library path: ${relPath}`);
  }
  const resolved = path.resolve(root, ...parts);
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (resolved !== root && !resolved.startsWith(prefix)) {
    throw new UnsafeStoragePathError(`path escapes resources: ${relPath}`);
  }
  return resolved;
}

export function assertSafeLibraryRel(relPath: string): string {
  resolveUnderResources(relPath);
  return relPath.replace(/\\/g, "/").replace(/^\/+/, "");
}

async function walkLocal(
  absDir: string,
  relBase: string,
  out: LibraryItem[],
): Promise<void> {
  let entries;
  try {
    entries = await readdir(absDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (ent.name.startsWith(".")) continue;
    const abs = path.join(absDir, ent.name);
    const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      await walkLocal(abs, rel, out);
      continue;
    }
    if (!ent.isFile()) continue;
    const ext = path.extname(ent.name).toLowerCase();
    const kind = kindFromExt(ext);
    if (!kind) continue;
    let bytes = 0;
    try {
      bytes = (await stat(abs)).size;
    } catch {
      continue;
    }
    const relPath = rel.replace(/\\/g, "/");
    const { category, subcategory } = parseLibraryRelPath(relPath);
    out.push({
      relPath,
      name: ent.name,
      category,
      subcategory,
      kind,
      bytes,
      source: "local",
    });
  }
}

export async function scanLocalLibrary(
  root = getResourcesRoot(),
): Promise<LibraryItem[]> {
  try {
    await access(root);
  } catch {
    return [];
  }
  const items: LibraryItem[] = [];
  await walkLocal(root, "", items);
  items.sort((a, b) => a.relPath.localeCompare(b.relPath, "es"));
  return items;
}

export async function localLibraryReady(
  root = getResourcesRoot(),
): Promise<boolean> {
  try {
    await access(root);
    return true;
  } catch {
    return false;
  }
}

export async function scanR2Library(): Promise<LibraryItem[]> {
  const r2 = await createR2Client();
  if (!r2) return [];
  const items: LibraryItem[] = [];
  let token: string | undefined;
  do {
    const res = (await r2.client.send(
      new r2.ListObjectsV2Command({
        Bucket: r2.bucket,
        ContinuationToken: token,
        MaxKeys: 1000,
      }),
    )) as {
      Contents?: Array<{ Key?: string; Size?: number }>;
      IsTruncated?: boolean;
      NextContinuationToken?: string;
    };
    for (const obj of res.Contents ?? []) {
      const key = obj.Key;
      if (!key || key.endsWith("/")) continue;
      const ext = path.extname(key).toLowerCase();
      const kind = kindFromExt(ext);
      if (!kind) continue;
      const { category, subcategory, name } = parseLibraryRelPath(key);
      items.push({
        relPath: key,
        name,
        category,
        subcategory,
        kind,
        bytes: obj.Size ?? 0,
        source: "r2",
      });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  items.sort((a, b) => a.relPath.localeCompare(b.relPath, "es"));
  return items;
}

export async function listLibrary(): Promise<LibraryListResult> {
  // Product default: R2-only. Local disk is for `pnpm sync:recursos` uploads.
  const force = (process.env.LIBRARY_SOURCE ?? "r2").toLowerCase().trim();
  const root = getResourcesRoot();

  if (force === "local") {
    const localOk = await localLibraryReady(root);
    if (!localOk) {
      return emptyListResult({
        source: "none",
        root,
        tip: `RESOURCES_ROOT no existe: ${root}`,
      });
    }
    const items = await scanLocalLibrary(root);
    const categories = [...new Set(items.map((i) => i.category))].sort((a, b) =>
      a.localeCompare(b, "es"),
    );
    return {
      source: "local",
      root,
      categories,
      sections: buildSectionsForItems(items),
      items,
    };
  }

  if (!isR2Configured()) {
    return emptyListResult({
      source: "none",
      root: null,
      tip: "Biblioteca en R2: configura R2_* en .env y ejecuta `pnpm sync:recursos`.",
    });
  }

  const items = await scanR2Library();
  const categories = [...new Set(items.map((i) => i.category))].sort((a, b) =>
    a.localeCompare(b, "es"),
  );
  return {
    source: "r2",
    root: null,
    categories,
    sections: buildSectionsForItems(items),
    items,
    tip:
      items.length === 0
        ? "Bucket R2 vacío — ejecuta `pnpm sync:recursos` desde ~/Videos/recursos"
        : undefined,
  };
}

/** In-process TTL for library listings (avoids ListObjects on every Recursos tab). */
export const LIBRARY_LIST_TTL_MS = 90_000;

type LibraryListCacheEntry = {
  at: number;
  data: LibraryListResult;
};

let libraryListCache: LibraryListCacheEntry | null = null;

export function clearLibraryListCache(): void {
  libraryListCache = null;
}

export async function listLibraryCached(opts?: {
  refresh?: boolean;
  ttlMs?: number;
}): Promise<{ data: LibraryListResult; cache: "hit" | "miss" }> {
  const ttl = opts?.ttlMs ?? LIBRARY_LIST_TTL_MS;
  const now = Date.now();
  if (
    !opts?.refresh &&
    libraryListCache &&
    now - libraryListCache.at < ttl
  ) {
    return { data: libraryListCache.data, cache: "hit" };
  }
  const data = await listLibrary();
  libraryListCache = { at: now, data };
  return { data, cache: "miss" };
}

/** Short-lived signed GET for shared recursos (browser loads directly from R2). */
export async function presignLibraryGet(opts: {
  key: string;
  expiresSec?: number;
}): Promise<{ url: string; bucket: string; key: string } | null> {
  const safe = assertSafeLibraryRel(opts.key);
  const r2 = await createR2Client();
  if (!r2) return null;
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  const url = await getSignedUrl(
    r2.client as never,
    new r2.GetObjectCommand({ Bucket: r2.bucket, Key: safe }),
    { expiresIn: opts.expiresSec ?? 1800 },
  );
  return { url, bucket: r2.bucket, key: safe };
}

export function librarySourceMode(): "local" | "r2" {
  const force = (process.env.LIBRARY_SOURCE ?? "r2").toLowerCase().trim();
  return force === "local" ? "local" : "r2";
}

export async function openLibraryFile(relPath: string): Promise<{
  source: "local" | "r2";
  stream: NodeJS.ReadableStream;
  bytes: number | null;
  mimeType: string;
  name: string;
}> {
  const safe = assertSafeLibraryRel(relPath);
  const ext = path.extname(safe).toLowerCase();
  const mimeType = mimeFromExt(ext);
  const name = path.basename(safe);
  const force = (process.env.LIBRARY_SOURCE ?? "r2").toLowerCase().trim();
  const root = getResourcesRoot();
  const preferLocal = force === "local";

  if (preferLocal) {
    const abs = resolveUnderResources(safe);
    const st = await stat(abs);
    return {
      source: "local",
      stream: createReadStream(abs),
      bytes: st.size,
      mimeType,
      name,
    };
  }

  const r2 = await createR2Client();
  if (!r2) {
    throw new Error("library file not available (no local path and no R2)");
  }
  const res = (await r2.client.send(
    new r2.GetObjectCommand({ Bucket: r2.bucket, Key: safe }),
  )) as {
    Body?: NodeJS.ReadableStream;
    ContentLength?: number;
    ContentType?: string;
  };
  if (!res.Body) {
    throw new Error(`R2 object missing: ${safe}`);
  }
  return {
    source: "r2",
    stream: res.Body,
    bytes: res.ContentLength ?? null,
    mimeType: res.ContentType || mimeType,
    name,
  };
}

export async function readLibraryFileBuffer(relPath: string): Promise<{
  buffer: Buffer;
  mimeType: string;
  name: string;
  kind: LibraryKind;
  source: "local" | "r2";
}> {
  const opened = await openLibraryFile(relPath);
  const ext = path.extname(opened.name).toLowerCase();
  const kind = kindFromExt(ext);
  if (!kind) {
    throw new Error(`unsupported library media: ${opened.name}`);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of opened.stream as AsyncIterable<Buffer | Uint8Array | string>) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return {
    buffer: Buffer.concat(chunks),
    mimeType: opened.mimeType,
    name: opened.name,
    kind,
    source: opened.source,
  };
}

export async function syncLocalToR2(opts: {
  prune?: boolean;
  log?: (line: string) => void;
}): Promise<{ uploaded: number; skipped: number; pruned: number }> {
  const log = opts.log ?? console.log;
  const r2 = await createR2Client();
  if (!r2) {
    throw new Error("R2 not configured (set R2_* env vars)");
  }
  const root = getResourcesRoot();
  const local = await scanLocalLibrary(root);
  if (!local.length) {
    throw new Error(`No media under RESOURCES_ROOT=${root}`);
  }

  const remote = await scanR2Library();
  const remoteByKey = new Map(remote.map((r) => [r.relPath, r]));
  let uploaded = 0;
  let skipped = 0;
  let i = 0;

  for (const item of local) {
    i += 1;
    const existing = remoteByKey.get(item.relPath);
    if (existing && existing.bytes === item.bytes) {
      skipped += 1;
      if (i % 50 === 0) {
        log(`progress ${i}/${local.length} (uploaded=${uploaded} skipped=${skipped})`);
      }
      continue;
    }
    const abs = resolveUnderResources(item.relPath);
    const body = createReadStream(abs);
    await r2.client.send(
      new r2.PutObjectCommand({
        Bucket: r2.bucket,
        Key: item.relPath,
        Body: body,
        ContentLength: item.bytes,
        ContentType: mimeFromExt(path.extname(item.name)),
      }),
    );
    uploaded += 1;
    remoteByKey.set(item.relPath, { ...item, source: "r2" });
    log(`uploaded ${item.relPath} (${(item.bytes / 1024 / 1024).toFixed(1)} MiB) [${i}/${local.length}]`);
  }

  let pruned = 0;
  if (opts.prune) {
    const localKeys = new Set(local.map((l) => l.relPath));
    for (const key of remoteByKey.keys()) {
      if (key.startsWith("_studio/")) continue;
      if (localKeys.has(key)) continue;
      await r2.client.send(
        new r2.DeleteObjectCommand({ Bucket: r2.bucket, Key: key }),
      );
      pruned += 1;
    }
  }

  log(`done uploaded=${uploaded} skipped=${skipped} pruned=${pruned}`);
  return { uploaded, skipped, pruned };
}
