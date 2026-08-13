/** Same-origin relative path only — blocks open redirects from `?next=`. */
export function safeRelativeNext(raw: string | null | undefined): string {
  const value = (raw ?? "").trim() || "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.includes("://") || value.includes("\\")) return "/";
  return value;
}
