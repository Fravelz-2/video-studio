import { listLibrary } from "@video-studio/db";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** List shared recursos library (local-first, R2 fallback). */
export async function GET() {
  try {
    const data = await listLibrary();
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
