import { listLibrary } from "@video-studio/db";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";

export const runtime = "nodejs";

/** List shared recursos library (local-first, R2 fallback). */
export async function GET() {
  try {
    const data = await listLibrary();
    return NextResponse.json(data);
  } catch {
    return jsonError("library unavailable", 500);
  }
}
