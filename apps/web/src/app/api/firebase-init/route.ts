import { NextResponse } from "next/server";
import { getFirebaseWebConfig } from "@/lib/firebase/config";

/** Served at /__/firebase/init.json via rewrite (Firebase Auth helper). */
export async function GET() {
  const config = getFirebaseWebConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Firebase not configured" },
      { status: 503 },
    );
  }
  return NextResponse.json(config, {
    headers: {
      "Cache-Control": "public, max-age=300",
    },
  });
}
