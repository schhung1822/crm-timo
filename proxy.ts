import { NextResponse, type NextRequest } from "next/server";
import { LOGIN_PATH, SESSION_COOKIE } from "@/lib/account";

/**
 * Cổng đầu tiên: chưa có cookie phiên thì đưa về trang đăng nhập, nhớ trang đang định vào.
 *
 * Đây chỉ là kiểm tra "có cookie hay chưa" cho nhanh và để không lộ khung giao diện. Cookie có hợp lệ,
 * còn hạn, đúng vai trò hay không do từng API kiểm lại với cơ sở dữ liệu (lib/server/auth.ts: requireUser);
 * phiên hỏng thì API trả 401 và trang tự chuyển về đăng nhập.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const { pathname, searchParams } = request.nextUrl;
  searchParams.delete("_rsc");
  const target = pathname + (searchParams.size ? `?${searchParams}` : "");
  const login = new URL(LOGIN_PATH, request.url);
  if (target !== "/") login.searchParams.set("next", target);
  return NextResponse.redirect(login);
}

export const config = {
  // Bỏ qua: API (tự kiểm), tệp tĩnh của Next, ảnh, biểu tượng, manifest, mọi đường dẫn có dấu chấm (tệp) và chính trang đăng nhập.
  matcher: ["/((?!api/|_next/|img/|dang-nhap|icon|apple-icon|manifest|favicon|.*\\..*).*)"],
};
