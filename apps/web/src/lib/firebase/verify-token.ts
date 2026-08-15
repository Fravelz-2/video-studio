import { createRemoteJWKSet, jwtVerify } from "jose";

const COOKIE_NAME = "studio_firebase_token";

const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

export type FirebaseSessionUser = {
  uid: string;
  email: string;
  displayName: string;
};

export function firebaseSessionCookieName(): string {
  return COOKIE_NAME;
}

export function getFirebaseProjectId(): string | undefined {
  return process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || undefined;
}

export async function verifyFirebaseIdToken(
  token: string,
): Promise<FirebaseSessionUser | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId || !token.trim()) return null;
  try {
    const { payload } = await jwtVerify(token.trim(), JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    const email =
      typeof payload.email === "string" ? payload.email.trim() : "";
    if (!email || !payload.sub) return null;
    const name =
      typeof payload.name === "string"
        ? payload.name
        : typeof payload.email === "string"
          ? payload.email
          : "";
    return {
      uid: String(payload.sub),
      email,
      displayName: name,
    };
  } catch {
    return null;
  }
}

export function readFirebaseTokenFromRequest(req: Request): string | undefined {
  const cookieHeader = req.headers.get("cookie");
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(";");
  const prefix = `${COOKIE_NAME}=`;
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return undefined;
}

export async function getFirebaseUserFromRequest(
  req: Request,
): Promise<FirebaseSessionUser | null> {
  const token = readFirebaseTokenFromRequest(req);
  if (!token) return null;
  return verifyFirebaseIdToken(token);
}
