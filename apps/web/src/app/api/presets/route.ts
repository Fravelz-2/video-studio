import { PRESETS } from "@video-studio/core";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Product-facing presets (prompt-to-video stays frozen / hidden). */
const PRODUCT_PRESETS = PRESETS.filter((p) => p.id !== "prompt-to-video");

/** List canonical automation pipelines for agents and the Automate UI. */
export async function GET() {
  return NextResponse.json({
    presets: PRODUCT_PRESETS,
    frozen: ["prompt-to-video"],
  });
}
