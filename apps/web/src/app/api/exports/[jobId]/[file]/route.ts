import {
  exportsDir,
  isR2UserMedia,
  presignUserGet,
  prisma,
  thumbsDir,
  userExportKey,
} from "@video-studio/db";
import { createReadStream } from "node:fs";
import { access, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";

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

const CLIP_FLAT = /^clip-([1-9]\d{0,2})\.(mp4|srt|jpg|json)$/;

function isAllowedExportName(name: string): boolean {
  if (ALLOWED.has(name)) return true;
  const m = CLIP_FLAT.exec(name);
  if (!m) return false;
  const n = Number(m[1]);
  return n >= 1 && n <= 100;
}

export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { jobId: rawJobId, file } = await params;

  const idCheck = requireSafeId(rawJobId, "job id");
  if (!idCheck.ok) return idCheck.response;
  const jobId = idCheck.id;

  const job = await prisma.job.findFirst({
    where: { id: jobId, ownerId: auth.principal.userId },
  });
  if (!job) return jsonError("not found", 404);

  const safe = path.basename(file);
  if (!isAllowedExportName(safe)) {
    return jsonError("forbidden", 403);
  }

  if (isR2UserMedia()) {
    try {
      const key = userExportKey(auth.principal.userId, jobId, safe);
      const signed = await presignUserGet({ key, expiresSec: 3600 });
      if (signed) {
        return NextResponse.redirect(signed.url, 302);
      }
    } catch {
      /* fall through to disk */
    }
  }

  let exportsPath: string;
  let thumbsPath: string;
  try {
    exportsPath = path.join(exportsDir(jobId), safe);
    thumbsPath = path.join(thumbsDir(jobId), safe);
  } catch {
    return jsonError("invalid path", 400);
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
    return jsonError("not found", 404);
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
