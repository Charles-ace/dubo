import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/*": ["./data/**/*", "./fixtures/**/*"],
  },
};

export default nextConfig;
