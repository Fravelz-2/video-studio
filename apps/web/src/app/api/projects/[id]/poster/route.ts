import { absoluteFromStorage } from "@video-studio/db";
import { createReadStream } from "node:fs";
import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { z } from "zod";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { statIfExists } from "@/lib/fs-serve";
import {
  ensureProjectPoster,
  resolvePosterSourceForProject,
  writeProjectPosterJpeg,
} from "@/lib/posters/project-poster";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const MAX_POSTER_BYTES = 15 * 1024 * 1024;

const bodySchema = z.object({
  atSec: z.number().finite().min(0).max(86_400).optional(),
});

export async function GET(_req: Request, { params }: Params) {
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const ensured = await ensureProjectPoster(id);
  if (!ensured.ok) {
    return jsonError(ensured.error, ensured.status);
  }

  let abs: string;
  try {
    abs = absoluteFromStorage(ensured.posterPath);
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
      "Content-Type": "image/jpeg",
      "Content-Length": String(st.size),
      "Cache-Control": "private, max-age=60",
    },
  });
}

export async function POST(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "projects-poster");
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  let json: unknown = {};
  try {
    json = await req.json();
  } catch {
    /* empty ok — regenerate default */
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }

  const source = await resolvePosterSourceForProject(id);
  if (!source) {
    return jsonError("no media for poster", 404);
  }

  const ensured = await ensureProjectPoster(id, {
    atSec: parsed.data.atSec,
    force: true,
  });
  if (!ensured.ok) {
    return jsonError(ensured.error, ensured.status);
  }

  return NextResponse.json({
    posterUrl: `/api/projects/${id}/poster?v=${ensured.posterAtSec}`,
    posterAtSec: ensured.posterAtSec,
    assetId: source.source.assetId,
    durationSec: source.source.durationSec,
  });
}

/** Store a client-composed still (multipart `file` JPEG + optional `atSec`). */
export async function PUT(req: Request, { params }: Params) {
  const limited = enforceMutationRateLimit(req, "projects-poster");
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "project id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError("invalid form data", 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return jsonError("file required", 400);
  }
  if (file.size > MAX_POSTER_BYTES) {
    return jsonError("file too large", 413);
  }
  const atSec = Number(form.get("atSec") ?? 0);

  const written = await writeProjectPosterJpeg(
    id,
    Buffer.from(await file.arrayBuffer()),
    atSec,
  );
  if (!written.ok) {
    return jsonError(written.error, written.status);
  }

  return NextResponse.json({
    posterUrl: `/api/projects/${id}/poster?v=${written.posterAtSec}`,
    posterAtSec: written.posterAtSec,
  });
}
