import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  authConfigured,
  firebaseAuthConfigured,
  isMachineTokenRequest,
  publishableKeyLeaksSecret,
} from "@/lib/studio-auth";
import { getFirebaseUserFromRequest } from "@/lib/firebase/verify-token";

export async function proxy(req: NextRequest) {
  if (publishableKeyLeaksSecret()) {
    return NextResponse.json(
      {
        error:
          "NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY must not equal STUDIO_API_TOKEN in production",
      },
      { status: 503 },
    );
  }

  const path = req.nextUrl.pathname;
  // Public: session cookie write, Firebase helper, readiness flags (no user data).
  if (
    path === "/api/auth/session" ||
    path === "/api/firebase-init" ||
    path === "/api/env-status"
  ) {
    return NextResponse.next();
  }

  if (!authConfigured()) {
    return NextResponse.json(
      { error: "Auth is not configured (STUDIO_API_TOKEN or Firebase)" },
      { status: 503 },
    );
  }

  if (isMachineTokenRequest(req)) {
    return NextResponse.next();
  }

  if (!firebaseAuthConfigured()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await getFirebaseUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
