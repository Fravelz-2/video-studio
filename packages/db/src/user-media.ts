import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createUserMediaR2Client, isR2UserMedia } from "./r2-client";

const SAFE_FILE = /^[a-zA-Z0-9._-]+$/;

export function userUploadKey(
  userId: string,
  assetId: string,
  ext: string,
): string {
  const e = ext.startsWith(".") ? ext : `.${ext}`;
  return `${userId}/uploads/${assetId}/source${e}`;
}

/** Server-side upload paths. Never trust client `storagePath` / `storageKey`. */
export function resolveCanonicalUpload(opts: {
  userId: string;
  assetId: string;
  filename: string;
}): { ext: string; storageKey: string; storagePath: string } {
  const ext = path.extname(opts.filename).toLowerCase() || ".bin";
  return {
    ext,
    storageKey: userUploadKey(opts.userId, opts.assetId, ext),
    storagePath: `uploads/${opts.assetId}/source${ext}`,
  };
}

export function userExportKey(
  userId: string,
  jobId: string,
  name: string,
): string {
  if (name.includes("..") || name.includes("/") || name.includes("\\")) {
    throw new Error(`unsafe export name: ${name}`);
  }
  const base = path.basename(name);
  if (!SAFE_FILE.test(base)) {
    throw new Error(`unsafe export name: ${name}`);
  }
  return `${userId}/exports/${jobId}/${base}`;
}

export async function presignUserPut(opts: {
  key: string;
  contentType: string;
  contentLength?: number;
  expiresSec?: number;
}): Promise<{ url: string; bucket: string; key: string } | null> {
  const r2 = await createUserMediaR2Client();
  if (!r2) return null;
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  const url = await getSignedUrl(
    r2.client as never,
    new PutObjectCommand({
      Bucket: r2.bucket,
      Key: opts.key,
      ContentType: opts.contentType,
      ...(opts.contentLength != null
        ? { ContentLength: opts.contentLength }
        : {}),
    }),
    { expiresIn: opts.expiresSec ?? 3600 },
  );
  return { url, bucket: r2.bucket, key: opts.key };
}

export async function presignUserGet(opts: {
  key: string;
  expiresSec?: number;
}): Promise<{ url: string; bucket: string; key: string } | null> {
  const r2 = await createUserMediaR2Client();
  if (!r2) return null;
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  const url = await getSignedUrl(
    r2.client as never,
    new GetObjectCommand({ Bucket: r2.bucket, Key: opts.key }),
    { expiresIn: opts.expiresSec ?? 3600 },
  );
  return { url, bucket: r2.bucket, key: opts.key };
}

export async function headUserObject(key: string): Promise<{
  exists: boolean;
  bytes: number | null;
  contentType: string | null;
}> {
  const r2 = await createUserMediaR2Client();
  if (!r2) return { exists: false, bytes: null, contentType: null };
  const s3 = await import("@aws-sdk/client-s3");
  try {
    const res = await r2.client.send(
      new s3.HeadObjectCommand({ Bucket: r2.bucket, Key: key }),
    );
    return {
      exists: true,
      bytes: typeof res.ContentLength === "number" ? res.ContentLength : null,
      contentType: res.ContentType ?? null,
    };
  } catch {
    return { exists: false, bytes: null, contentType: null };
  }
}

/** First bytes of an R2 object for magic-byte sniff (complete upload). */
export async function readUserObjectPrefix(
  key: string,
  maxBytes = 65_536,
): Promise<Buffer | null> {
  const r2 = await createUserMediaR2Client();
  if (!r2) return null;
  try {
    const res = await r2.client.send(
      new GetObjectCommand({
        Bucket: r2.bucket,
        Key: key,
        Range: `bytes=0-${Math.max(0, maxBytes - 1)}`,
      }),
    );
    if (!res.Body) return null;
    const chunks: Buffer[] = [];
    for await (const chunk of res.Body as AsyncIterable<Uint8Array>) {
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  } catch {
    return null;
  }
}

export async function downloadUserObjectToFile(
  key: string,
  absPath: string,
): Promise<void> {
  const r2 = await createUserMediaR2Client();
  if (!r2) throw new Error("R2 user media not configured");
  const res = await r2.client.send(
    new GetObjectCommand({ Bucket: r2.bucket, Key: key }),
  );
  if (!res.Body) throw new Error(`R2 object missing: ${key}`);
  await mkdir(path.dirname(absPath), { recursive: true });
  await pipeline(res.Body as NodeJS.ReadableStream, createWriteStream(absPath));
}

export async function uploadFileToUserMedia(opts: {
  key: string;
  absPath: string;
  contentType: string;
  contentLength: number;
}): Promise<void> {
  const r2 = await createUserMediaR2Client();
  if (!r2) throw new Error("R2 user media not configured");
  await r2.client.send(
    new PutObjectCommand({
      Bucket: r2.bucket,
      Key: opts.key,
      Body: createReadStream(opts.absPath),
      ContentType: opts.contentType,
      ContentLength: opts.contentLength,
    }),
  );
}

export { isR2UserMedia };
