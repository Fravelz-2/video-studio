import { createId, emptyProbe } from "@video-studio/core";
import {
  assertOwnerCanUpload,
  isR2UserMedia,
  presignUserPut,
  userUploadKey,
} from "@video-studio/db";
import { jsonError, planLimitResponse } from "@/lib/api-response";
import { claimUploadMeta } from "@/lib/media-magic";
import { enforceMutationRateLimit } from "@/lib/mutation-rate-limit";
import { requirePrincipal } from "@/lib/principal";
import { NextResponse } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

const bodySchema = z.object({
  filename: z.string().min(1).max(240),
  mimeType: z.string().min(1).max(120),
  bytes: z.number().int().positive(),
});

export async function POST(req: Request) {
  const auth = await requirePrincipal(req);
  if (!auth.ok) return auth.response;
  const limited = enforceMutationRateLimit(req, "assets-sign", auth.principal.userId);
  if (limited) return limited;

  if (!isR2UserMedia()) {
    return jsonError("MEDIA_BACKEND is local — use POST /api/assets", 400);
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return jsonError("invalid json", 400);
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonError("invalid body", 400, { details: parsed.error.flatten() });
  }

  const quota = await assertOwnerCanUpload(
    auth.principal.userId,
    auth.principal.plan,
    parsed.data.bytes,
  );
  if (!quota.ok) return planLimitResponse(quota);

  const claimed = claimUploadMeta(parsed.data.filename, parsed.data.mimeType);
  if (!claimed) {
    return jsonError("unsupported media type", 415);
  }
  const assetId = createId();
  const storageKey = userUploadKey(auth.principal.userId, assetId, claimed.ext);
  const signed = await presignUserPut({
    key: storageKey,
    contentType: claimed.mimeType,
    contentLength: parsed.data.bytes,
  });
  if (!signed) {
    return jsonError("R2 user media not configured", 503);
  }

  return NextResponse.json({
    assetId,
    storageKey,
    storagePath: `uploads/${assetId}/source${claimed.ext}`,
    uploadUrl: signed.url,
    probe: emptyProbe(),
  });
}
