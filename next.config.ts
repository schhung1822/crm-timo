import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Huy hiệu của Next ở chế độ dev đè lên nút của ứng dụng khi đem đi demo.
  devIndicators: false,
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
