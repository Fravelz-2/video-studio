import { NextResponse } from "next/server";
import {
  firebaseSessionCookieName,
  verifyFirebaseIdToken,
} from "@/lib/firebase/verify-token";
import { firebaseAuthConfigured } from "@/lib/firebase/config";

export async function POST(req: Request) {
  if (!firebaseAuthConfigured()) {
    return NextResponse.json(
      { error: "Firebase Auth is not configured" },
      { status: 503 },
    );
  }
  const body = (await req.json().catch(() => null)) as {
    idToken?: string;
  } | null;
  const idToken = body?.idToken?.trim();
  if (!idToken) {
    return NextResponse.json({ error: "idToken required" }, { status: 400 });
  }
  const user = await verifyFirebaseIdToken(idToken);
  if (!user) {
    return NextResponse.json({ error: "Invalid idToken" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true, email: user.email });
  res.cookies.set(firebaseSessionCookieName(), idToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 55, // ID tokens last ~1h; refresh before expiry
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(firebaseSessionCookieName(), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
