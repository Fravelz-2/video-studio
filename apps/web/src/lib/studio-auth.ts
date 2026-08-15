/**
 * Machine token (n8n / local) + helpers. Session auth is in principal.ts.
 * Edge-safe constant-time compare (no node:crypto).
 */

export function getExpectedStudioToken(): string | undefined {
  const token = process.env.STUDIO_API_TOKEN?.trim();
  return token || undefined;
}

export function firebaseAuthConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() &&
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() &&
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim(),
  );
}

/** @deprecated Use firebaseAuthConfigured — kept for older call sites/docs. */
export function supabaseAuthConfigured(): boolean {
  return firebaseAuthConfigured();
}

export function authConfigured(): boolean {
  return Boolean(getExpectedStudioToken() || firebaseAuthConfigured());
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

const QUERY_TOKEN_PATHS = [
  /^\/api\/media(?:\/|$)/,
  /^\/api\/exports(?:\/|$)/,
  /^\/api\/library\/file(?:\/|$)/,
];

/** Query `?token=` is only valid on GET media/export/library file URLs. */
export function isQueryTokenPath(method: string, pathname: string): boolean {
  if (method.toUpperCase() !== "GET") return false;
  return QUERY_TOKEN_PATHS.some((re) => re.test(pathname));
}

export function isQueryTokenAllowed(req: Request): boolean {
  try {
    return isQueryTokenPath(req.method, new URL(req.url).pathname);
  } catch {
    return false;
  }
}

/**
 * True when Vercel production would inline the machine secret as a public key.
 */
export function publishableKeyLeaksSecret(): boolean {
  if (process.env.VERCEL_ENV !== "production") return false;
  const pub = process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY?.trim();
  const secret = getExpectedStudioToken();
  if (!pub || !secret) return false;
  return timingSafeEqualString(pub, secret);
}

export function isMachineTokenRequest(req: Request): boolean {
  const expected = getExpectedStudioToken();
  if (!expected) return false;
  const bearer = extractBearerToken(req);
  if (bearer && timingSafeEqualString(bearer, expected)) return true;
  if (!isQueryTokenAllowed(req)) return false;
  const query = extractQueryToken(req);
  return Boolean(query && timingSafeEqualString(query, expected));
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
      error: "Auth is not configured (STUDIO_API_TOKEN or Firebase)",
    };
  }
  if (isMachineTokenRequest(req)) return { ok: true };
  if (firebaseAuthConfigured()) {
    // Session cookie is verified in proxy.ts / requirePrincipal.
    return { ok: true };
  }
  return { ok: false, status: 401, error: "Unauthorized" };
}
