"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  GoogleAuthProvider,
  signInWithCredential,
} from "firebase/auth";
import { PageLoader } from "@/components/loading";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { firebaseAuthConfigured } from "@/lib/firebase/config";
import {
  googleGisConfigured,
  requestGoogleAccessToken,
} from "@/lib/firebase/google-gis";
import { safeRelativeNext } from "@/lib/safe-next";

async function establishSession(idToken: string): Promise<string | null> {
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return body.error || `Error ${res.status}`;
  }
  return null;
}

function LoginForm() {
  const search = useSearchParams();
  const router = useRouter();
  const nextFromQuery = safeRelativeNext(search.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signInGoogle() {
    if (!firebaseAuthConfigured()) {
      setError(
        "Firebase Auth no está configurado. Faltan NEXT_PUBLIC_FIREBASE_* en el entorno.",
      );
      return;
    }
    if (!googleGisConfigured()) {
      setError(
        "Falta NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID (cliente OAuth web de Google).",
      );
      return;
    }
    const auth = getFirebaseAuth();
    if (!auth) {
      setError("No se pudo inicializar Firebase Auth.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // GIS popup (Google) + Firebase credential — skips Firebase auth iframe
      // that Firefox Enhanced Tracking Protection blocks as auth/internal-error.
      const accessToken = await requestGoogleAccessToken();
      const credential = GoogleAuthProvider.credential(null, accessToken);
      const cred = await signInWithCredential(auth, credential);
      const err = await establishSession(await cred.user.getIdToken());
      if (err) {
        setError(err);
        setBusy(false);
        return;
      }
      router.replace(nextFromQuery);
    } catch (e) {
      const err = e as { code?: string; message?: string };
      const detail =
        err?.code || err?.message
          ? `${err.message || "Error"}${err.code ? ` (${err.code})` : ""}`
          : e instanceof Error
            ? e.message
            : "Error al iniciar sesión";
      setError(detail);
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 text-foreground">
      <div className="w-full max-w-sm space-y-4 rounded-[var(--panel-radius)] border border-border bg-panel p-6">
        <h1 className="text-lg font-semibold">Video Studio</h1>
        <p className="text-sm text-muted">
          Entra con Google. Las cuentas nuevas son Gratis. Pro lo activa el
          admin en la base de datos.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void signInGoogle()}
          className="w-full rounded-[var(--control-radius)] bg-accent px-4 py-2.5 text-sm font-medium text-accent-fg disabled:opacity-60"
        >
          {busy ? "Conectando…" : "Continuar con Google"}
        </button>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<PageLoader label="Cargando…" />}>
      <LoginForm />
    </Suspense>
  );
}
