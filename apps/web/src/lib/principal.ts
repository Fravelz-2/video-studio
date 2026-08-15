import { normalizePlan, type PlanId } from "@video-studio/core";
import { ensureSystemUser, ensureUserFromAuth } from "@video-studio/db";
import { jsonError } from "@/lib/api-response";
import {
  authConfigured,
  firebaseAuthConfigured,
  isMachineTokenRequest,
} from "@/lib/studio-auth";
import { getFirebaseUserFromRequest } from "@/lib/firebase/verify-token";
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
      response: jsonError("Auth is not configured (STUDIO_API_TOKEN or Firebase)", 503),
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

  if (!firebaseAuthConfigured()) {
    return { ok: false, response: jsonError("Unauthorized", 401) };
  }

  const fbUser = await getFirebaseUserFromRequest(req);
  if (!fbUser) {
    return { ok: false, response: jsonError("Unauthorized", 401) };
  }
  const row = await ensureUserFromAuth({
    id: fbUser.uid,
    email: fbUser.email,
    displayName: fbUser.displayName,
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
