import { assertStudioAuth } from "@/lib/studio-auth";
import { jsonError } from "@/lib/api-response";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Local single-user identity for MCP / tooling. */
export async function GET(req: Request) {
  const auth = assertStudioAuth(req);
  if (!auth.ok) return jsonError(auth.error, auth.status);
  return NextResponse.json({
    user: {
      id: "local",
      email: "local@studio",
      displayName: "Local",
      plan: "local",
    },
    mode: "local",
  });
}
