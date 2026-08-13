import {
  absoluteFromStorage,
  prisma,
  timelinePreviewRelPaths,
} from "@video-studio/db";
import { createReadStream } from "node:fs";
import { access, stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string; file: string }> };

const ALLOWED = new Set(["waveform.png", "filmstrip.jpg"]);

export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { id: rawId, file } = await params;
  const idCheck = requireSafeId(rawId, "asset id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  if (!ALLOWED.has(file)) {
    return jsonError("invalid file", 400);
  }

  const asset = await prisma.asset.findFirst({
    where: { id, ownerId: auth.principal.userId },
  });
  if (!asset) {
    return jsonError("not found", 404);
  }

  const rel = timelinePreviewRelPaths(id);
  const relPath = file === "waveform.png" ? rel.waveform : rel.filmstrip;
  let abs: string;
  try {
    abs = absoluteFromStorage(relPath);
  } catch {
    return jsonError("invalid path", 400);
  }

  try {
    await access(abs);
  } catch {
    return jsonError("not ready", 404);
  }

  let st;
  try {
    st = await stat(abs);
  } catch {
    return jsonError("not ready", 404);
  }

  const stream = createReadStream(abs);
  const webStream = Readable.toWeb(stream) as unknown as ReadableStream;
  const contentType =
    file.endsWith(".png") ? "image/png" : "image/jpeg";
  return new NextResponse(webStream, {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(st.size),
      "Cache-Control": "private, max-age=60, must-revalidate",
    },
  });
}
