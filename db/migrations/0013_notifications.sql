-- Thông báo trong ứng dụng (cái chuông) và thông báo đẩy tới điện thoại, máy tính (Web Push).
-- Các bảng này nằm ngoài sổ đồng bộ (/api/data): máy chủ tự ghi khi có việc cần báo, trình duyệt đọc qua /api/notifications.

-- Mỗi dòng là một thông báo gửi cho một tài khoản. read_at NULL = chưa đọc, tính vào con số trên chuông và trên biểu tượng ứng dụng.
CREATE TABLE notifications (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- Loại việc: lead, order (xem lib/notices.ts)
  kind       text        NOT NULL,
  title      text        NOT NULL,
  body       text        NOT NULL DEFAULT '',
  -- Trang mở ra khi bấm vào thông báo; luôn là đường dẫn trong ứng dụng
  url        text        NOT NULL DEFAULT '/',
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz
);
CREATE INDEX notifications_user_idx ON notifications (user_id, id DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

-- Cặp khoá VAPID của máy chủ để ký thông báo đẩy. Một dòng duy nhất, máy chủ tự tạo lần đầu cần tới,
-- nên không phải đặt biến môi trường nào. Đổi cặp khoá thì mọi thiết bị phải bật thông báo lại.
CREATE TABLE push_keys (
  id          boolean     PRIMARY KEY DEFAULT true CHECK (id),
  public_key  text        NOT NULL,
  private_key text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Thiết bị đã bật thông báo đẩy. Gắn với phiên đăng nhập: đăng xuất hay phiên hết hạn thì thiết bị thôi nhận,
-- để người dùng sau trên cùng máy không nhận thông báo của người trước.
CREATE TABLE push_subscriptions (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Địa chỉ nhận của dịch vụ đẩy (Google, Apple, Mozilla, Microsoft) cấp cho trình duyệt này
  endpoint   text        NOT NULL UNIQUE,
  user_id    bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_id text        NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  -- Khoá công khai và mã xác thực của trình duyệt, dùng để mã hoá nội dung thông báo
  p256dh     text        NOT NULL,
  auth       text        NOT NULL,
  -- Trang đã bật thông báo (https://…), ghi vào phần liên hệ của chữ ký VAPID
  origin     text        NOT NULL DEFAULT '',
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);
