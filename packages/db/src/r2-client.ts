export type R2Credentials = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint: string;
};

export type R2BucketConfig = R2Credentials & { bucket: string };

function readCredentials(): R2Credentials | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const endpoint =
    process.env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  if (!accountId || !accessKeyId || !secretAccessKey || !endpoint) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, endpoint };
}

/** Biblioteca de recursos (shared). */
export function getLibraryR2Config(): R2BucketConfig | null {
  const creds = readCredentials();
  if (!creds) return null;
  const bucket = process.env.R2_BUCKET?.trim() || "video-studio-recursos";
  return { ...creds, bucket };
}

/** Private user uploads/exports. */
export function getUserMediaR2Config(): R2BucketConfig | null {
  const creds = readCredentials();
  if (!creds) return null;
  const bucket =
    process.env.R2_MEDIA_BUCKET?.trim() || "video-studio-media";
  return { ...creds, bucket };
}

/** @deprecated use getLibraryR2Config */
export function getR2Config() {
  return getLibraryR2Config();
}

export function isR2Configured(): boolean {
  return getLibraryR2Config() != null;
}

export function mediaBackend(): "local" | "r2" {
  const raw = (process.env.MEDIA_BACKEND ?? "local").trim().toLowerCase();
  return raw === "r2" ? "r2" : "local";
}

export function isR2UserMedia(): boolean {
  return mediaBackend() === "r2" && getUserMediaR2Config() != null;
}

export type R2Handle = {
  client: import("@aws-sdk/client-s3").S3Client;
  bucket: string;
  ListObjectsV2Command: typeof import("@aws-sdk/client-s3").ListObjectsV2Command;
  GetObjectCommand: typeof import("@aws-sdk/client-s3").GetObjectCommand;
  PutObjectCommand: typeof import("@aws-sdk/client-s3").PutObjectCommand;
  DeleteObjectCommand: typeof import("@aws-sdk/client-s3").DeleteObjectCommand;
};

export async function createR2Handle(
  cfg: R2BucketConfig,
): Promise<R2Handle> {
  const s3 = await import("@aws-sdk/client-s3");
  const client = new s3.S3Client({
    region: "auto",
    endpoint: cfg.endpoint,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  return {
    client,
    bucket: cfg.bucket,
    ListObjectsV2Command: s3.ListObjectsV2Command,
    GetObjectCommand: s3.GetObjectCommand,
    PutObjectCommand: s3.PutObjectCommand,
    DeleteObjectCommand: s3.DeleteObjectCommand,
  };
}

export async function createLibraryR2Client(): Promise<R2Handle | null> {
  const cfg = getLibraryR2Config();
  if (!cfg) return null;
  return createR2Handle(cfg);
}

export async function createUserMediaR2Client(): Promise<R2Handle | null> {
  const cfg = getUserMediaR2Config();
  if (!cfg) return null;
  return createR2Handle(cfg);
}
