import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Raised from 1MB default to support tenant photo uploads
      bodySizeLimit: "8mb",
    },
  },
};

export default nextConfig;
