import { normalizePlan, type PlanId } from "@video-studio/core";
import { ensureSystemUser, ensureUserFromAuth } from "@video-studio/db";
import { jsonError } from "@/lib/api-response";
import {
  authConfigured,
  isMachineTokenRequest,
  supabaseAuthConfigured,
} from "@/lib/studio-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { NextResponse } from "next/server";

export type StudioPrincipal = {
  userId: string;
  email: string;
  displayName: string;
  plan: PlanId;
  kind: "user" | "machine";
};

export type PrincipalResult =
  | { ok: true; principal: StudioPrincipal }
  | { ok: false; response: NextResponse };

export async function requirePrincipal(req: Request): Promise<PrincipalResult> {
  if (!authConfigured()) {
    return {
      ok: false,
      response: jsonError("Auth is not configured (STUDIO_API_TOKEN or Supabase)", 503),
    };
  }

  if (isMachineTokenRequest(req)) {
    const row = await ensureSystemUser();
    return {
      ok: true,
      principal: {
        userId: row.id,
        email: row.email,
        displayName: row.displayName,
        plan: normalizePlan(row.plan),
        kind: "machine",
      },
    };
  }

  if (!supabaseAuthConfigured()) {
    return { ok: false, response: jsonError("Unauthorized", 401) };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { ok: false, response: jsonError("Unauthorized", 401) };
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email) {
    return { ok: false, response: jsonError("Unauthorized", 401) };
  }
  const meta = data.user.user_metadata as { full_name?: string; name?: string };
  const row = await ensureUserFromAuth({
    id: data.user.id,
    email: data.user.email,
    displayName: meta?.full_name || meta?.name || "",
  });
  return {
    ok: true,
    principal: {
      userId: row.id,
      email: row.email,
      displayName: row.displayName,
      plan: normalizePlan(row.plan),
      kind: "user",
    },
  };
}

export function ownerWhere(userId: string) {
  return { ownerId: userId };
}
