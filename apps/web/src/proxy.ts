import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import {
  authConfigured,
  isMachineTokenRequest,
  publishableKeyLeaksSecret,
  supabaseAuthConfigured,
} from "@/lib/studio-auth";

export async function proxy(req: NextRequest) {
  if (publishableKeyLeaksSecret()) {
    return NextResponse.json(
      {
        error:
          "NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY must not equal STUDIO_API_TOKEN in production",
      },
      { status: 503 },
    );
  }

  if (!authConfigured()) {
    return NextResponse.json(
      { error: "Auth is not configured (STUDIO_API_TOKEN or Supabase)" },
      { status: 503 },
    );
  }

  if (isMachineTokenRequest(req)) {
    return NextResponse.next();
  }

  if (!supabaseAuthConfigured()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let response = NextResponse.next({ request: req });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            req.cookies.set(name, value);
          });
          response = NextResponse.next({ request: req });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return response;
}

export const config = {
  matcher: ["/api/:path*"],
};
