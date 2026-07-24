import { absoluteFromStorage, prisma } from "@video-studio/db";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { Readable } from "node:stream";

export const runtime = "nodejs";

type Params = { params: Promise<{ assetId: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { assetId } = await params;
  const asset = await prisma.asset.findUnique({ where: { id: assetId } });
  if (!asset) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const abs = absoluteFromStorage(asset.storagePath);
  const st = await stat(abs);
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
