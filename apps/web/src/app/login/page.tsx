"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { safeRelativeNext } from "@/lib/safe-next";

function LoginForm() {
  const search = useSearchParams();
  const next = safeRelativeNext(search.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const supabase = createSupabaseBrowserClient();

  async function signInGoogle() {
    if (!supabase) {
      setError(
        "Supabase no está configurado. En local usa STUDIO_API_TOKEN + NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const origin = window.location.origin;
      const { error: err } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
        },
      });
      if (err) setError(err.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al iniciar sesión");
    } finally {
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
          className="w-full rounded-md bg-accent px-3 py-2 text-sm font-medium text-background disabled:opacity-50"
        >
          {busy ? "Redirigiendo…" : "Continuar con Google"}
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
