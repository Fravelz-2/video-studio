import { absoluteFromStorage, prisma } from "@video-studio/db";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { z } from "zod";
import { jsonError, requireSafeId } from "@/lib/api-response";
import { requirePrincipal } from "@/lib/principal";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { ensureTemplatePoster } from "@/lib/posters/project-poster";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  atSec: z.number().finite().min(0).max(86_400).optional(),
});

export async function GET(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "template id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const tpl = await prisma.template.findFirst({
    where: {
      id,
      OR: [{ origin: "system" }, { ownerId: auth.principal.userId }],
    },
    select: { id: true },
  });
  if (!tpl) return jsonError("not found", 404);

  const ensured = await ensureTemplatePoster(id);
  if (!ensured.ok) {
    return jsonError(ensured.error, ensured.status);
  }

  let abs: string;
  try {
    abs = absoluteFromStorage(ensured.posterPath);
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
      "Content-Type": "image/jpeg",
      "Content-Length": String(st.size),
      "Cache-Control": "private, max-age=60",
    },
  });
}

export async function POST(req: Request, { params }: Params) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "templates-poster", auth.principal.userId);
  if (limited) return limited;

  const { id: rawId } = await params;
  const idCheck = requireSafeId(rawId, "template id");
  if (!idCheck.ok) return idCheck.response;
  const id = idCheck.id;

  const tpl = await prisma.template.findFirst({
    where: { id, ownerId: auth.principal.userId },
    select: { id: true },
  });
  if (!tpl) return jsonError("not found", 404);

  let json: unknown = {};
  try {
    json = await req.json();
  } catch {
    /* empty ok */
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, {
      details: parsed.error.flatten(),
    });
  }

  const ensured = await ensureTemplatePoster(id, {
    atSec: parsed.data.atSec,
    force: true,
  });
  if (!ensured.ok) {
    return jsonError(ensured.error, ensured.status);
  }

  return NextResponse.json({
    posterUrl: `/api/templates/${id}/poster?v=${ensured.posterAtSec}`,
    posterAtSec: ensured.posterAtSec,
  });
}
