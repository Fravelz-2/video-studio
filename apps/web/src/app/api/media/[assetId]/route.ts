import {
  absoluteFromStorage,
  isR2UserMedia,
  presignUserGet,
  prisma,
  serializeAssetBytes,
} from "@video-studio/db";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";

export const runtime = "nodejs";

type Params = { params: Promise<{ assetId: string }> };

export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { assetId: rawId } = await params;
  const idCheck = requireSafeId(rawId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const assetId = idCheck.id;

  const asset = await prisma.asset.findFirst({
    where: { id: assetId, ownerId: auth.principal.userId },
  });
  if (!asset) {
    return jsonError("not found", 404);
  }

  if (isR2UserMedia() && asset.storageKey) {
    const signed = await presignUserGet({ key: asset.storageKey, expiresSec: 3600 });
    if (signed) {
      return NextResponse.redirect(signed.url, 302);
    }
  }

  let abs: string;
  try {
    abs = absoluteFromStorage(asset.storagePath);
  } catch {
    return jsonError("invalid storage path", 400);
  }

  let st;
  try {
    st = await stat(abs);
  } catch {
    return jsonError("not found", 404);
  }

  const stream = createReadStream(abs);
  const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
  return new NextResponse(webStream, {
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Length": String(st.size || serializeAssetBytes(asset.bytes)),
      "Accept-Ranges": "bytes",
    },
  });
}
