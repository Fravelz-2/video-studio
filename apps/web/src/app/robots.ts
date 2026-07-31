import type { MetadataRoute } from "next";

function siteOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3000";
  }
}

/**
 * Editor surfaces stay private; agent docs are crawlable for discoverability.
 * Root `/` is allowed so link previews can resolve OG tags (page remains noindex).
 */
export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/docs", "/docs/", "/brand/", "/icon.svg"],
        disallow: ["/edit/", "/api/", "/photo"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
