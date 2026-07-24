import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@video-studio/core"],
  serverExternalPackages: ["@prisma/client", "prisma", "@video-studio/db"],
  async headers() {
    return [
      {
        source: "/openvid/ffmpeg/:path*",
        headers: [
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
