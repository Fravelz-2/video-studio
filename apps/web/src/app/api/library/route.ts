import { listLibraryCached } from "@video-studio/db";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api-response";

export const runtime = "nodejs";

/** List shared recursos library (TTL cache; ?refresh=1 forces ListObjects). */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const refresh =
      url.searchParams.get("refresh") === "1" ||
      url.searchParams.get("refresh") === "true";
    const { data, cache } = await listLibraryCached({ refresh });
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "private, max-age=60",
        "X-Library-Cache": cache,
      },
    });
  } catch {
    return jsonError("library unavailable", 500);
  }
}
