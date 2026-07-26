/**
 * Browser fetch wrapper that attaches STUDIO_API_TOKEN for /api/* calls.
 */

function studioBearer(): string | undefined {
  const token = process.env.NEXT_PUBLIC_STUDIO_API_TOKEN?.trim();
  return token || undefined;
}

export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Authorization")) {
    const token = studioBearer();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }
  return fetch(input, { ...init, headers });
}
