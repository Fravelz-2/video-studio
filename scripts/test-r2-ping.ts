/**
 * Ping R2 credentials from .env against R2_BUCKET.
 * Usage: pnpm --filter @video-studio/web exec tsx ../../scripts/test-r2-ping.ts
 */
import { config } from "dotenv";
import path from "node:path";
import { PutObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { REPO_ROOT, getR2Config } from "@video-studio/db";

config({ path: path.join(REPO_ROOT, ".env") });

async function main() {
  const cfg = getR2Config();
  if (!cfg) {
    console.error("R2 not configured in .env");
    process.exit(1);
  }
  const client = new S3Client({
    region: "auto",
    endpoint: cfg.endpoint,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: "_studio/ping.txt",
      Body: Buffer.from(`ping ${new Date().toISOString()}\n`),
      ContentType: "text/plain",
    }),
  );
  const listed = await client.send(
    new ListObjectsV2Command({ Bucket: cfg.bucket, MaxKeys: 10 }),
  );
  console.log(
    JSON.stringify(
      {
        ok: true,
        bucket: cfg.bucket,
        keys: (listed.Contents ?? []).map((c) => c.Key),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
