"use client";

import { useEffect } from "react";
import { onIdTokenChanged } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { apiFetch } from "@/lib/api-fetch";

/**
 * Keeps the httpOnly session cookie in sync when Firebase refreshes the ID token.
 * Does not clear the cookie on null (persistence may lag); sign-out clears explicitly.
 *
 * Not a queryable resource — token→cookie sync is a side effect of Firebase Auth.
 * Project has no react-query/SWR; apiFetch + AbortController is the local pattern.
 */
export function FirebaseSessionRefresh() {
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;

    let cancelled = false;
    const controllers = new Set<AbortController>();

    const unsub = onIdTokenChanged(auth, (user) => {
      if (!user || cancelled) return;
      const controller = new AbortController();
      controllers.add(controller);
      void user
        .getIdToken()
        .then((idToken) =>
          apiFetch("/api/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken }),
            signal: controller.signal,
          }),
        )
        .catch(() => {
          /* session sync is best-effort */
        })
        .finally(() => {
          controllers.delete(controller);
        });
    });

    return () => {
      cancelled = true;
      unsub();
      for (const c of controllers) c.abort();
      controllers.clear();
    };
  }, []);
  return null;
}
