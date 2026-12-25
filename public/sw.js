/*
 * Service worker của CRM TIMO: chỉ để nhận thông báo đẩy và đặt con số trên biểu tượng ứng dụng.
 * Không chặn, không lưu đệm yêu cầu nào của trang, nên không ảnh hưởng tới việc tải ứng dụng.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const text = (x) => (typeof x === "string" ? x : "");

/** Chỉ mở đường dẫn trong chính ứng dụng. */
function appUrl(raw) {
  try {
    const url = new URL(text(raw) || "/", self.location.origin);
    return url.origin === self.location.origin ? url.href : self.location.origin + "/";
  } catch {
    return self.location.origin + "/";
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const tag = text(data.tag);
  const unread = Number(data.badge);
  event.waitUntil(
    (async () => {
      // Luôn hiện thông báo: iPhone và Chrome thu hồi quyền nếu nhận thông báo đẩy mà không hiện gì.
      await self.registration.showNotification(text(data.title) || "CRM TIMO", {
        body: text(data.body),
        icon: "/img/logo/app-192.png",
        badge: "/img/logo/badge-96.png",
        ...(tag ? { tag, renotify: true } : {}),
        data: { url: appUrl(data.url) },
      });
      // Con số trên biểu tượng ở màn hình chính (iPhone, máy tính). Android tự hiện chấm theo thông báo chưa xem.
      if (self.navigator.setAppBadge && Number.isFinite(unread) && unread > 0) {
        try {
          await self.navigator.setAppBadge(unread);
        } catch {
          // Thiết bị không cho đặt con số: bỏ qua, thông báo vẫn hiện.
        }
      }
      // Ứng dụng đang mở thì báo để chuông cập nhật ngay, không chờ lần hỏi kế tiếp.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) w.postMessage({ type: "timo:push" });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = appUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((w) => "focus" in w);
      if (open) {
        // Ứng dụng đang mở: đưa lên trước rồi nhờ trang tự chuyển tới đúng chỗ, không tải lại cả trang.
        try {
          await open.focus();
        } catch {
          // Không đưa lên trước được thì vẫn chuyển trang.
        }
        open.postMessage({ type: "timo:open", url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// Trình duyệt tự đổi địa chỉ nhận (hiếm gặp): báo lại cho máy chủ để thông báo không bị đứt.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      const next =
        event.newSubscription ||
        (old ? await self.registration.pushManager.subscribe(old.options) : null);
      if (!next) return;
      await fetch("/api/push", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: next.toJSON(), replaces: old ? old.endpoint : undefined }),
      });
    })(),
  );
});
