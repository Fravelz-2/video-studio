import { PRESETS } from "@video-studio/core";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Product-facing presets (prompt-to-video stays frozen / hidden). */
const PRODUCT_PRESETS = PRESETS.filter((p) => p.id !== "prompt-to-video");

/** Agent-facing only (n8n / curl). Automate UI uses `@video-studio/core` PRESETS in-process. */
export async function GET() {
  return NextResponse.json({
    presets: PRODUCT_PRESETS,
    frozen: ["prompt-to-video"],
  });
}
