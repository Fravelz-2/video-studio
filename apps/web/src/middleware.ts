import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { assertStudioAuth } from "@/lib/studio-auth";

export function middleware(req: NextRequest) {
  const result = assertStudioAuth(req);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
