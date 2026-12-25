"use client";

import { ApiError, asJson, call, failure, onAuthError } from "./api";
import { CHANGE_PASSWORD_PATH, LOGIN_PATH, safeNext, withNext, type SessionUser } from "./account";
import { clearBadge } from "./notify";

/**
 * Phía trình duyệt của đăng nhập. Cookie phiên là httpOnly nên trang không đọc được; mọi việc đều
 * hỏi máy chủ. Chuyển trang sau đăng nhập/đăng xuất dùng điều hướng cứng (tải lại trang) để sổ và
 * dữ liệu của người trước không còn nằm trong bộ nhớ của trình duyệt.
 */

const here = () => location.pathname + location.search;
const onAuthPage = () => location.pathname === LOGIN_PATH || location.pathname === CHANGE_PASSWORD_PATH;

/** Về trang đăng nhập, nhớ trang đang xem để quay lại sau khi đăng nhập. */
export function goToLogin(next = here()) {
  location.replace(withNext(LOGIN_PATH, safeNext(next)));
}

/** Máy chủ trả 401 hoặc 403 "phải đổi mật khẩu" ở bất kỳ API nào thì đưa người dùng tới đúng chỗ. */
export function installAuthRedirects() {
  onAuthError((e) => {
    if (e.status === 401 && e.body.code === "unauthenticated" && !onAuthPage()) goToLogin();
    if (e.status === 403 && e.body.code === "must_change_password" && location.pathname !== CHANGE_PASSWORD_PATH)
      location.replace(withNext(CHANGE_PASSWORD_PATH, safeNext(here())));
  });
}

/** Người đang đăng nhập, hoặc null nếu chưa. Lỗi mạng hay máy chủ thì ném lại để trang báo. */
export async function fetchSession(): Promise<SessionUser | null> {
  const res = await fetch("/api/auth/session", { cache: "no-store" });
  if (res.status === 401) return null;
  if (!res.ok) throw await failure(res);
  return (await res.json()).user as SessionUser;
}

export async function signIn(username: string, password: string, remember: boolean): Promise<SessionUser> {
  // Dùng fetch trực tiếp: 401 ở đây là "sai mật khẩu", không phải "phiên hết hạn".
  const res = await fetch("/api/auth/login", {
    method: "POST",
    cache: "no-store",
    ...asJson({ username, password, remember }),
  });
  if (!res.ok) throw await failure(res);
  return (await res.json()).user as SessionUser;
}

export async function signOut() {
  try {
    await call("/api/auth/logout", { method: "POST" });
  } catch {
    // Máy chủ không trả lời cũng cứ về trang đăng nhập; cookie sẽ tự hết hạn hoặc bị từ chối ở lần sau.
  }
  // Đăng xuất thì máy chủ thôi gửi thông báo đẩy tới thiết bị này; xoá luôn con số trên biểu tượng ứng dụng.
  clearBadge();
  location.replace(LOGIN_PATH);
}

export async function changePassword(current: string, next: string): Promise<SessionUser> {
  const res = await fetch("/api/auth/password", {
    method: "POST",
    cache: "no-store",
    ...asJson({ current, next }),
  });
  if (!res.ok) throw await failure(res);
  return (await res.json()).user as SessionUser;
}

/** Câu báo lỗi cho người dùng từ một lỗi bất kỳ. */
export function messageOf(e: unknown, fallback = "Có lỗi xảy ra. Hãy thử lại.") {
  if (e instanceof ApiError) return e.message;
  if (e instanceof TypeError) return "Không nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.";
  return e instanceof Error ? e.message : fallback;
}
