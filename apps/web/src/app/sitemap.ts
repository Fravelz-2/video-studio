import type { MetadataRoute } from "next";

/** Public docs only — studio routes stay noindex / out of the sitemap. */
const DOC_PATHS = [
  "/docs",
  "/docs/auth",
  "/docs/mcp",
  "/docs/playbook/talking-head-short",
  "/docs/api",
  "/docs/api/projects",
  "/docs/api/assets",
  "/docs/api/jobs",
  "/docs/api/exports",
  "/docs/api/presets",
  "/docs/api/media",
] as const;

function siteOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  return DOC_PATHS.map((path) => ({
    url: `${origin}${path}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: path === "/docs" ? 0.9 : path.startsWith("/docs/api") ? 0.7 : 0.8,
  }));
}
