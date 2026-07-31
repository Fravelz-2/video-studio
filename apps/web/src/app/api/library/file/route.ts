import {
  openLibraryFile,
  UnsafeStoragePathError,
} from "@video-studio/db";
import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { jsonError, publicErrorMessage } from "@/lib/api-response";

export const runtime = "nodejs";

/** Stream a library file for preview (Bearer auth via middleware). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const relPath = url.searchParams.get("path");
  if (!relPath) {
    return jsonError("path required", 400);
  }

  try {
    const file = await openLibraryFile(relPath);
    const webStream = Readable.toWeb(
      file.stream as import("node:stream").Readable,
    ) as unknown as ReadableStream;
    const headers: Record<string, string> = {
      "Content-Type": file.mimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(file.name)}"`,
      "X-Library-Source": file.source,
    };
    if (file.bytes != null) {
      headers["Content-Length"] = String(file.bytes);
    }
    return new NextResponse(webStream, { headers });
  } catch (err) {
    if (err instanceof UnsafeStoragePathError) {
      return jsonError(publicErrorMessage(err, "invalid path"), 400);
    }
    const raw = err instanceof Error ? err.message : "";
    if (/not available|missing|ENOENT/i.test(raw)) {
      return jsonError("library file not found", 404);
    }
    return jsonError("library file unavailable", 500);
  }
}
