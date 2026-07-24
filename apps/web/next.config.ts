import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@video-studio/core", "@video-studio/db"],
  serverExternalPackages: ["@prisma/client", "prisma"],
};

export default nextConfig;
