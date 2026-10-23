import { absoluteFromStorage, prisma } from "@video-studio/db";
import { createReadStream } from "node:fs";
import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { statIfExists } from "@/lib/fs-serve";

export const runtime = "nodejs";

type Params = { params: Promise<{ assetId: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { assetId: rawId } = await params;
  const idCheck = requireSafeId(rawId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const assetId = idCheck.id;

  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) {
    return jsonError("not found", 404);
  }

  let abs: string;
  try {
    abs = absoluteFromStorage(asset.storagePath);
  } catch {
    return jsonError("invalid storage path", 400);
  }

  const st = await statIfExists(abs);
  if (!st) {
    return jsonError("not found", 404);
  }

  const stream = createReadStream(abs);
  const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
  return new NextResponse(webStream, {
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Length": String(st.size),
      "Accept-Ranges": "bytes",
    },
  });
}
