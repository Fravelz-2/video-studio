import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// Monorepo: Next only auto-loads apps/web/.env* — pull tokens from repo root.
const monorepoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const requireFromRoot = createRequire(path.join(monorepoRoot, "package.json"));
const { config: loadDotenv } = requireFromRoot("dotenv") as typeof import("dotenv");
loadDotenv({ path: path.join(monorepoRoot, ".env") });

const isDev = process.env.NODE_ENV === "development";

// React Refresh / DevTools need eval() in development; keep production strict.
const scriptSrc = [
  "'self'",
  "'unsafe-inline'",
  "'wasm-unsafe-eval'",
  "blob:",
  ...(isDev ? ["'unsafe-eval'"] : []),
].join(" ");

// HMR (webpack/turbopack) uses WebSockets; some browsers are strict about
// matching connect-src for ws/wss even for same-origin.
const connectSrc = [
  "'self'",
  "https://*.supabase.co",
  "wss://*.supabase.co",
  "https://*.r2.cloudflarestorage.com",
  ...(isDev ? ["ws:", "wss:"] : []),
].join(" ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), microphone=(self), display-capture=(self), geolocation=()",
  },
  // Theme boot uses a tiny inline script; COEP already set per-route below.
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://*.r2.cloudflarestorage.com https://*.googleusercontent.com",
      "media-src 'self' blob: https://*.r2.cloudflarestorage.com",
      "font-src 'self' data:",
      `connect-src ${connectSrc}`,
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  transpilePackages: ["@video-studio/core"],
  serverExternalPackages: ["@prisma/client", "prisma", "@video-studio/db"],
  // Monorepo: trace Prisma engines + empty SQLite template into serverless functions.
  outputFileTracingRoot: monorepoRoot,
  outputFileTracingIncludes: {
    "/*": [
      "./packages/db/src/generated/**/*",
      "./apps/web/packages/db/src/generated/**/*",
    ],
  },
  // Turbopack 16.2.x can runaway on CPU/RAM with a bloated FS cache
  // (https://github.com/vercel/next.js/issues/94915). Prefer `pnpm dev` (webpack);
  // if using `dev:turbo`, keep the disk cache off to limit growth.
  experimental: {
    turbopackFileSystemCacheForDev: false,
    // proxy.ts matches /api/* and buffers the request body (default 10MB).
    // Truncation breaks multipart FormData parsing on large media uploads.
    // Keep in sync with MAX_UPLOAD_BYTES (default 500 MiB).
    proxyClientMaxBodySize:
      Number(process.env.MAX_UPLOAD_BYTES) > 0
        ? Number(process.env.MAX_UPLOAD_BYTES)
        : 524_288_000,
  },
  // Inlined for the browser apiFetch helper (same value as STUDIO_API_TOKEN locally).
  // Do NOT put STUDIO_API_TOKEN here — that would leak the server secret into the client bundle.
  env: {
    NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_STUDIO_API_TOKEN ??
      "",
  },
  async headers() {
    return [
      {
        source: "/openvid/ffmpeg/:path*",
        headers: [
          // Single-thread ffmpeg.wasm — match page COEP (no SharedArrayBuffer needed).
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
          ...securityHeaders,
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...securityHeaders,
        ],
      },
    ];
  },
};

export default nextConfig;
