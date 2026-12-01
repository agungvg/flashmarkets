import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@pm-amm/sdk"],
  webpack(config) {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
      crypto: false,
      stream: false,
      buffer: false,
      util: false,
      url: false,
      assert: false,
      path: false,
      os: false,
    };
    return config;
  },
};

export default nextConfig;
