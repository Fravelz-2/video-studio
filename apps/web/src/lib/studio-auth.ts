/**
 * Machine token (n8n / local) + helpers. Session auth is in principal.ts.
 * Edge-safe constant-time compare (no node:crypto).
 */

export function getExpectedStudioToken(): string | undefined {
  const token = process.env.STUDIO_API_TOKEN?.trim();
  return token || undefined;
}

export function supabaseAuthConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
  );
}

export function authConfigured(): boolean {
  return Boolean(getExpectedStudioToken() || supabaseAuthConfigured());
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

export function isMachineTokenRequest(req: Request): boolean {
  const expected = getExpectedStudioToken();
  if (!expected) return false;
  const provided = extractBearerToken(req) ?? extractQueryToken(req);
  return Boolean(provided && timingSafeEqualString(provided, expected));
}

export type StudioAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

/**
 * Proxy/edge gate: machine token OR (caller already verified session).
 * Missing all auth config → 503; bad/missing credentials → 401.
 */
export function assertStudioAuth(req: Request): StudioAuthResult {
  if (!authConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "Auth is not configured (STUDIO_API_TOKEN or Supabase)",
    };
  }
  if (isMachineTokenRequest(req)) return { ok: true };
  if (supabaseAuthConfigured()) {
    // Session is checked asynchronously in proxy.ts via Supabase.
    return { ok: true, deferSession: true } as StudioAuthResult & {
      deferSession?: boolean;
    };
  }
  return { ok: false, status: 401, error: "Unauthorized" };
}
