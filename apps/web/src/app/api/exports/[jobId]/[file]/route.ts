import { absoluteFromStorage, exportsDir, thumbsDir } from "@video-studio/db";
import { createReadStream } from "node:fs";
import { access, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Params = { params: Promise<{ jobId: string; file: string }> };

const ALLOWED = new Set([
  "output.mp4",
  "captions.srt",
  "copy.json",
  "cover.jpg",
]);

export async function GET(_req: Request, { params }: Params) {
  const { jobId, file } = await params;
  const safe = path.basename(file);
  if (!ALLOWED.has(safe) && !safe.endsWith(".mp4") && !safe.endsWith(".jpg")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const candidates = [
    path.join(exportsDir(jobId), safe),
    path.join(thumbsDir(jobId), safe),
  ];
  let abs: string | null = null;
  for (const c of candidates) {
    try {
      await access(c);
      abs = c;
      break;
    } catch {
      /* try next */
    }
  }
  if (!abs) {
    // also allow relative storage path decode
    try {
      const decoded = absoluteFromStorage(decodeURIComponent(safe));
      await access(decoded);
      abs = decoded;
    } catch {
      return NextResponse.json({ error: "not found" }, { status: 404 });
    }
  }

  const st = await stat(abs);
  const stream = createReadStream(abs);
  const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
  const type = abs.endsWith(".mp4")
    ? "video/mp4"
    : abs.endsWith(".srt")
      ? "text/plain"
      : abs.endsWith(".json")
        ? "application/json"
        : abs.endsWith(".jpg")
          ? "image/jpeg"
          : "application/octet-stream";
  return new NextResponse(webStream, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(st.size),
      "Content-Disposition": `attachment; filename="${safe}"`,
    },
  });
}
