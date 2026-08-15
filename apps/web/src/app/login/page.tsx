"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithRedirect,
} from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { firebaseAuthConfigured } from "@/lib/firebase/config";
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
  // Start busy only when Firebase can complete a redirect (avoid sync setState in effect).
  const [busy, setBusy] = useState(() => Boolean(getFirebaseAuth()));

  // COOP: same-origin breaks signInWithPopup — use redirect + complete here.
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    let cancelled = false;
    void (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (cancelled) return;
        if (result?.user) {
          const stored =
            typeof sessionStorage !== "undefined"
              ? sessionStorage.getItem("studio_login_next")
              : null;
          if (stored) sessionStorage.removeItem("studio_login_next");
          const dest = safeRelativeNext(stored || nextFromQuery);
          const idToken = await result.user.getIdToken();
          const err = await establishSession(idToken);
          if (cancelled) return;
          if (err) {
            setError(err);
            setBusy(false);
            return;
          }
          router.replace(dest);
          return;
        }
      } catch (e) {
        if (!cancelled) {
          const err = e as { code?: string; message?: string; customData?: unknown };
          const detail =
            err?.code || err?.message
              ? `${err.message || "Error"}${err.code ? ` (${err.code})` : ""}`
              : e instanceof Error
                ? e.message
                : "Error al iniciar sesión";
          setError(detail);
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [nextFromQuery, router]);

  async function signInGoogle() {
    if (!firebaseAuthConfigured()) {
      setError(
        "Firebase Auth no está configurado. Faltan NEXT_PUBLIC_FIREBASE_* en el entorno.",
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
      // Persist next across the Google redirect hop.
      sessionStorage.setItem("studio_login_next", nextFromQuery);
      await signInWithRedirect(auth, new GoogleAuthProvider());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al iniciar sesión");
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
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-background text-muted">
          Cargando…
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
