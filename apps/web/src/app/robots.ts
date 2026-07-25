import type { MetadataRoute } from "next";

/** Editor app: discourage indexing of private studio surfaces. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      disallow: "/",
    },
  };
}
