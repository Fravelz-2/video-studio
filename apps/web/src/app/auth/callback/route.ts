import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next") || "/";
  const supabase = await createSupabaseServerClient();
  if (code && supabase) {
    await supabase.auth.exchangeCodeForSession(code);
  }
  const dest = new URL(next, url.origin);
  if (dest.origin !== url.origin) {
    return NextResponse.redirect(new URL("/", url.origin));
  }
  return NextResponse.redirect(dest);
}
