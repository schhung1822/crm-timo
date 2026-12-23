import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Huy hiệu của Next ở chế độ dev đè lên nút của ứng dụng khi đem đi demo.
  devIndicators: false,
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Mục Màu sắc đã gộp vào Tài liệu → Bảng thông tin vải; giữ đường dẫn cũ cho ai đã lưu.
  redirects: async () => [
    { source: "/mau-sac", destination: "/tai-lieu/bang-vai", permanent: false },
  ],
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
