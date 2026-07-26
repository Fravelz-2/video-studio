import { PRESETS } from "@video-studio/core";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** List canonical automation pipelines for agents and the Automate UI. */
export async function GET() {
  return NextResponse.json({ presets: PRESETS });
}
