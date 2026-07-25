export type UserProfile = {
  displayName: string;
  avatarDataUrl: string | null;
};

export const USER_PROFILE_STORAGE_KEY = "video-studio.user-profile";

export const DEFAULT_USER_PROFILE: UserProfile = {
  displayName: "",
  avatarDataUrl: null,
};

const MAX_AVATAR_EDGE = 256;
const AVATAR_MIME = "image/jpeg";
const AVATAR_QUALITY = 0.85;

export function isUserProfile(value: unknown): value is UserProfile {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.displayName === "string" &&
    (v.avatarDataUrl === null || typeof v.avatarDataUrl === "string")
  );
}

export function readStoredUserProfile(): UserProfile {
  if (typeof window === "undefined") return DEFAULT_USER_PROFILE;
  try {
    const raw = window.localStorage.getItem(USER_PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_USER_PROFILE;
    const parsed: unknown = JSON.parse(raw);
    return isUserProfile(parsed) ? parsed : DEFAULT_USER_PROFILE;
  } catch {
    return DEFAULT_USER_PROFILE;
  }
}

export function writeStoredUserProfile(profile: UserProfile) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      USER_PROFILE_STORAGE_KEY,
      JSON.stringify(profile),
    );
  } catch {
    /* quota / private mode */
  }
}

/** Resize + compress so localStorage stays within quota. */
export function fileToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.onload = () => {
      const src = typeof reader.result === "string" ? reader.result : null;
      if (!src) {
        reject(new Error("No se pudo leer la imagen"));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Imagen no válida"));
      img.onload = () => {
        const scale = Math.min(
          1,
          MAX_AVATAR_EDGE / Math.max(img.width, img.height),
        );
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas no disponible"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL(AVATAR_MIME, AVATAR_QUALITY));
        } catch (err) {
          reject(err instanceof Error ? err : new Error("Error al comprimir"));
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
