/**
 * Browser fetch wrapper that attaches the studio publishable key for same-origin /api/* calls.
 */

function studioBearer(): string | undefined {
  const token = process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY?.trim();
  return token || undefined;
}

function isStudioApiUrl(input: RequestInfo | URL): boolean {
  try {
    if (typeof input === "string") {
      if (input.startsWith("/api/") || input === "/api") return true;
      if (input.startsWith("/")) return false;
      const u = new URL(input, "http://local.invalid");
      return u.pathname === "/api" || u.pathname.startsWith("/api/");
    }
    if (input instanceof URL) {
      return input.pathname === "/api" || input.pathname.startsWith("/api/");
    }
    return false;
  } catch {
    return false;
  }
}

export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Authorization") && isStudioApiUrl(input)) {
    const token = studioBearer();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  return fetch(input, { ...init, headers });
}
