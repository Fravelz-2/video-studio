/**
 * Bearer auth for /api/* (local-first single-user studio).
 * Edge-safe constant-time compare (no node:crypto).
 */

export function getExpectedStudioToken(): string | undefined {
  const token = process.env.STUDIO_API_TOKEN?.trim();
  return token || undefined;
}

/** Constant-time string equality for equal-length secrets. */
export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) {
    out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return out === 0;
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.get("authorization");
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  return token || undefined;
}

/** Query token for <img>/<video> src (cannot send Authorization). */
export function extractQueryToken(req: Request): string | undefined {
  try {
    const url = new URL(req.url);
    const token = url.searchParams.get("token")?.trim();
    return token || undefined;
  } catch {
    return undefined;
  }
}

export type StudioAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

/**
 * Validate Authorization: Bearer or ?token= against STUDIO_API_TOKEN.
 * Missing env → 503; missing/wrong secret → 401.
 */
export function assertStudioAuth(req: Request): StudioAuthResult {
  const expected = getExpectedStudioToken();
  if (!expected) {
    return {
      ok: false,
      status: 503,
      error: "STUDIO_API_TOKEN is not configured",
    };
  }
  const provided = extractBearerToken(req) ?? extractQueryToken(req);
  if (!provided || !timingSafeEqualString(provided, expected)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}
