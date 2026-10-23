export type MediaBackend = "local" | "r2";

/** User media is always local disk; R2 direct upload was cloud-only. */
export function shouldUseDirectR2Upload(
  _mediaBackend?: MediaBackend | string | null,
): boolean {
  void _mediaBackend;
  return false;
}
