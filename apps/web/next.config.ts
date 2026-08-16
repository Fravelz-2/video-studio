import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// Monorepo: Next only auto-loads apps/web/.env* — pull tokens from repo root.
const monorepoRoot = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
// On Vercel, use project env vars only — never load a local `.env` that may
// have been uploaded by the CLI (would leak STUDIO_API_TOKEN into NEXT_PUBLIC_*).
const onVercel = Boolean(process.env.VERCEL);
if (!onVercel) {
  const requireFromRoot = createRequire(path.join(monorepoRoot, "package.json"));
  const { config: loadDotenv } = requireFromRoot("dotenv") as typeof import("dotenv");
  loadDotenv({ path: path.join(monorepoRoot, ".env") });
}

const isDev = process.env.NODE_ENV === "development";
const isVercelProduction = process.env.VERCEL_ENV === "production";

// React Refresh / DevTools need eval() in development; keep production strict.
const scriptSrc = [
  "'self'",
  "'unsafe-inline'",
  "'wasm-unsafe-eval'",
  "blob:",
  "https://accounts.google.com",
  ...(isDev ? ["'unsafe-eval'"] : []),
].join(" ");

// HMR (webpack/turbopack) uses WebSockets; some browsers are strict about
// matching connect-src for ws/wss even for same-origin.
const connectSrc = [
  "'self'",
  "https://*.googleapis.com",
  "https://*.firebaseio.com",
  "https://*.firebaseapp.com",
  "https://identitytoolkit.googleapis.com",
  "https://securetoken.googleapis.com",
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
      // 'self' required: same-origin authDomain loads /__/auth/iframe for Google redirect.
      "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://apis.google.com",
      "worker-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      // Google redirect starts with a form POST from the login page / auth helper.
      "form-action 'self' https://accounts.google.com https://*.google.com https://*.firebaseapp.com",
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
  // Production on Vercel must stay empty (cookie/Supabase auth); proxy returns 503 if equal.
  env: {
    NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY: isVercelProduction
      ? ""
      : (process.env.NEXT_PUBLIC_STUDIO_PUBLISHABLE_KEY ??
        process.env.NEXT_PUBLIC_STUDIO_API_TOKEN ??
        ""),
  },
  async rewrites() {
    const projectId =
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || "video-studio-ria";
    return {
      beforeFiles: [
        {
          // Firebase Auth helper + init.json (popup/iframe + optional proxy).
          source: "/__/auth/:path*",
          destination: `https://${projectId}.firebaseapp.com/__/auth/:path*`,
        },
        {
          source: "/__/firebase/init.json",
          destination: "/api/firebase-init",
        },
      ],
    };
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
      {
        // After catch-all so this wins for /login (last same-name header wins).
        // COEP credentialless + COOP same-origin break Firebase Google popup
        // (auth/internal-error). Login must opt out of both.
        source: "/login",
        headers: [
          { key: "Cross-Origin-Embedder-Policy", value: "unsafe-none" },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
        ],
      },
      {
        // Firebase Auth helper is rewritten onto this origin. Catch-all CSP
        // (frame-ancestors 'none') + COOP/COEP break the auth iframe/handler.
        source: "/__/auth/:path*",
        headers: [
          { key: "Cross-Origin-Embedder-Policy", value: "unsafe-none" },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.gstatic.com https://www.google.com https://apis.google.com",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: https:",
              "connect-src 'self' https://*.googleapis.com https://*.google.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
              "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://apis.google.com https://www.google.com",
              "frame-ancestors 'self'",
              "base-uri 'self'",
              "form-action 'self' https://accounts.google.com https://*.google.com",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
