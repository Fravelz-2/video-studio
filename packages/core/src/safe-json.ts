export type SafeParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function safeJsonParse<T = unknown>(raw: string): SafeParseResult<T> {
  try {
    return { ok: true, value: JSON.parse(raw) as T };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "invalid json",
    };
  }
}
