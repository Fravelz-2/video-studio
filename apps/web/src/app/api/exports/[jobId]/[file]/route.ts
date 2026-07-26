import { assertSafeId, exportsDir, thumbsDir } from "@video-studio/db";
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
  "clips.zip",
  "script.json",
]);

const CLIP_FLAT = /^clip-([1-9]\d?)\.(mp4|srt|jpg|json)$/;

function isAllowedExportName(name: string): boolean {
  if (ALLOWED.has(name)) return true;
  return CLIP_FLAT.test(name);
}

export async function GET(_req: Request, { params }: Params) {
  const { jobId, file } = await params;

  try {
    assertSafeId(jobId);
  } catch {
    return NextResponse.json({ error: "invalid job id" }, { status: 400 });
  }

  const safe = path.basename(file);
  if (!isAllowedExportName(safe)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let exportsPath: string;
  let thumbsPath: string;
  try {
    exportsPath = path.join(exportsDir(jobId), safe);
    thumbsPath = path.join(thumbsDir(jobId), safe);
  } catch {
    return NextResponse.json({ error: "invalid path" }, { status: 400 });
  }

  let abs: string | null = null;
  for (const c of [exportsPath, thumbsPath]) {
    try {
      await access(c);
      abs = c;
      break;
    } catch {
      /* try next */
    }
  }
  if (!abs) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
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
          : abs.endsWith(".zip")
            ? "application/zip"
            : "application/octet-stream";
  return new NextResponse(webStream, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(st.size),
      "Content-Disposition": `attachment; filename="${safe}"`,
    },
  });
}
