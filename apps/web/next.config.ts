import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@atlas/ui",
    "@atlas/charts",
    "@atlas/contracts",
    "@atlas/shared",
    "@atlas/design-system",
  ],
};

export default nextConfig;
