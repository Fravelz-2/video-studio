import { PRESETS } from "@video-studio/core";
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ presets: PRESETS });
}
