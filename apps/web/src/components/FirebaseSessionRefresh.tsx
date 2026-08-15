"use client";

import { useEffect } from "react";
import { onIdTokenChanged } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase/client";

/**
 * Keeps the httpOnly session cookie in sync when Firebase refreshes the ID token.
 * Does not clear the cookie on null (persistence may lag); sign-out clears explicitly.
 */
export function FirebaseSessionRefresh() {
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    return onIdTokenChanged(auth, (user) => {
      if (!user) return;
      void (async () => {
        const idToken = await user.getIdToken();
        await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
        });
      })();
    });
  }, []);
  return null;
}
