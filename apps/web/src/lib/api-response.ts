import { assertSafeId, UnsafeStoragePathError } from "@video-studio/db";
import type { PlanLimitDenial } from "@video-studio/core";
import { NextResponse } from "next/server";

/** Canonical JSON error shape for /api/* routes. */
export function jsonError(
  error: string,
  status: number,
  init?: { headers?: HeadersInit; details?: unknown },
): NextResponse {
  const body: { error: string; details?: unknown } = { error };
  if (init?.details !== undefined) body.details = init.details;
  return NextResponse.json(body, {
    status,
    headers: init?.headers,
  });
}

export function planLimitResponse(denial: PlanLimitDenial): NextResponse {
  return NextResponse.json(
    {
      error: denial.message,
      code: denial.code,
      plan: denial.plan,
      limit: denial.limit,
      current: denial.current,
    },
    { status: 403 },
  );
}

/** Validate route/body ids used as storage path segments. */
export function requireSafeId(
  id: string,
  label = "id",
): { ok: true; id: string } | { ok: false; response: NextResponse } {
  try {
    return { ok: true, id: assertSafeId(id) };
  } catch (err) {
    if (err instanceof UnsafeStoragePathError) {
      return { ok: false, response: jsonError(`invalid ${label}`, 400) };
    }
    return { ok: false, response: jsonError(`invalid ${label}`, 400) };
  }
}

/** Map unexpected errors to a safe client message (no paths/secrets). */
export function publicErrorMessage(
  err: unknown,
  fallback = "internal error",
): string {
  if (err instanceof UnsafeStoragePathError) {
    if (
      /escapes (storage|resources)|unsafe (id|path|library path|relative path)/i.test(
        err.message,
      )
    ) {
      return "invalid path";
    }
    if (/[/\\]/.test(err.message)) return fallback;
    return err.message.length > 200 ? fallback : err.message;
  }
  if (!(err instanceof Error)) return fallback;
  const msg = err.message;
  if (/[/\\]|\.ts\b|\.js\b|ENOENT|EACCES|EPERM/i.test(msg)) return fallback;
  if (msg.length > 200) return fallback;
  return msg || fallback;
}
