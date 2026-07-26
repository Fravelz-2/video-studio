import {
  absoluteFromStorage,
  assertSafeId,
  prisma,
  timelinePreviewRelPaths,
} from "@video-studio/db";
import { createReadStream } from "node:fs";
import { access, stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { Readable } from "node:stream";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string; file: string }> };

const ALLOWED = new Set(["waveform.png", "filmstrip.jpg"]);

export async function GET(_req: Request, { params }: Params) {
  const { id, file } = await params;
  try {
    assertSafeId(id);
  } catch {
    return NextResponse.json({ error: "invalid asset id" }, { status: 400 });
  }
  if (!ALLOWED.has(file)) {
    return NextResponse.json({ error: "invalid file" }, { status: 400 });
  }

  const asset = await prisma.asset.findUnique({ where: { id } });
  if (!asset) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const rel = timelinePreviewRelPaths(id);
  const relPath = file === "waveform.png" ? rel.waveform : rel.filmstrip;
  let abs: string;
  try {
    abs = absoluteFromStorage(relPath);
  } catch {
    return NextResponse.json({ error: "invalid path" }, { status: 400 });
  }

  try {
    await access(abs);
  } catch {
    return NextResponse.json({ error: "not ready" }, { status: 404 });
  }

  const st = await stat(abs);
  const stream = createReadStream(abs);
  const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
  const contentType =
    file.endsWith(".png") ? "image/png" : "image/jpeg";
  return new NextResponse(webStream, {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(st.size),
      "Cache-Control": "private, max-age=3600",
    },
  });
}
