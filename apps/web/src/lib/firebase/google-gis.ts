/** Google Identity Services → Firebase credential (avoids Firebase auth iframe). */

const GSI_SCRIPT = "https://accounts.google.com/gsi/client";
const SCOPES = "openid email profile";

type TokenResponse = {
  access_token?: string;
  error?: string;
  error_description?: string;
};

type TokenClient = {
  requestAccessToken: (opts?: { prompt?: string }) => void;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: TokenResponse) => void;
            error_callback?: (err: {
              type?: string;
              message?: string;
            }) => void;
          }) => TokenClient;
        };
      };
    };
  }
}

let gsiLoad: Promise<void> | null = null;

function googleClientId(): string | null {
  return process.env.NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID?.trim() || null;
}

export function googleGisConfigured(): boolean {
  return Boolean(googleClientId());
}

function loadGsi(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("GSI only runs in the browser"));
  }
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiLoad) return gsiLoad;
  gsiLoad = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GSI_SCRIPT}"]`,
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("No se pudo cargar Google Identity Services")),
        { once: true },
      );
      return;
    }
    const script = document.createElement("script");
    script.src = GSI_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("No se pudo cargar Google Identity Services"));
    document.head.appendChild(script);
  });
  return gsiLoad;
}

/** Opens Google's account picker and returns an OAuth access token. */
export async function requestGoogleAccessToken(): Promise<string> {
  const clientId = googleClientId();
  if (!clientId) {
    throw new Error(
      "Falta NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID (cliente OAuth de Firebase/Google).",
    );
  }
  await loadGsi();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error("Google Identity Services no está disponible.");
  }

  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(
              resp.error_description ||
                resp.error ||
                "Google no devolvió access_token",
            ),
          );
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(
          new Error(err.message || err.type || "Error de Google OAuth"),
        );
      },
    });
    client.requestAccessToken({ prompt: "select_account" });
  });
}
