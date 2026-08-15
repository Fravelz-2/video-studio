export type MediaBackend = "local" | "r2";

export function shouldUseDirectR2Upload(
  mediaBackend: MediaBackend | string | undefined | null,
): boolean {
  return (mediaBackend ?? "").toLowerCase() === "r2";
}
