import type { MetadataRoute } from "next";

/** Cho phép "Thêm vào màn hình chính" trên điện thoại và mở như một ứng dụng. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // Giữ nguyên `id` thì điện thoại coi đây vẫn là một ứng dụng dù sau này đổi trang mở đầu.
    id: "/",
    name: "CRM TIMO",
    short_name: "CRM TIMO",
    description: "Quản lý kho vải theo từng cây: nhập, xuất, công nợ và khách hàng.",
    start_url: "/",
    scope: "/",
    lang: "vi",
    display: "standalone",
    background_color: "#f7f8fc",
    theme_color: "#33367b",
    icons: [192, 512].flatMap((size) =>
      (["any", "maskable"] as const).map((purpose) => ({
        src: `/img/logo/app-${size}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
        purpose,
      })),
    ),
  };
}
