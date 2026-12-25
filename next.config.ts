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
  // Service worker nhận thông báo đẩy (public/sw.js): không lưu đệm để bản mới có hiệu lực ngay,
  // và chỉ cho nó chạy mã của chính trang này.
  headers: async () => [
    {
      source: "/sw.js",
      headers: [
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
      ],
    },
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
