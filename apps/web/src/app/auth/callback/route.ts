import { NextResponse } from "next/server";
import { safeRelativeNext } from "@/lib/safe-next";

/** Legacy OAuth redirect target — Firebase uses popup + /api/auth/session. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  return NextResponse.redirect(
    new URL(safeRelativeNext(url.searchParams.get("next")), url.origin),
  );
}
