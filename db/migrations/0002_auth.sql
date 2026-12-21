-- Tài khoản đăng nhập. Không có đăng ký tự do: quản trị viên (chủ xưởng) tạo tài khoản trong trang Tài khoản.

CREATE TABLE users (
  id                   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Luôn chữ thường; ứng dụng chuẩn hoá trước khi ghi, CHECK giữ cho dữ liệu sạch dù ghi bằng đường khác.
  username             text        NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9._-]{3,32}$'),
  display_name         text        NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 80),
  role                 text        NOT NULL CHECK (role IN ('owner', 'accountant', 'warehouse', 'sales')),
  -- scrypt$N$r$p$muối$băm (xem lib/server/password.ts)
  password_hash        text        NOT NULL,
  -- Mật khẩu do quản trị viên đặt hộ chỉ dùng được một lần: đăng nhập xong phải đổi ngay.
  must_change_password boolean     NOT NULL DEFAULT true,
  active               boolean     NOT NULL DEFAULT true,
  last_login_at        timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- Phiên đăng nhập. Chỉ lưu băm SHA-256 của mã trong cookie, nên lộ bảng này cũng không dùng được để đăng nhập.
CREATE TABLE sessions (
  id           text        PRIMARY KEY,
  user_id      bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  remember     boolean     NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  -- "Ghi nhớ": hạn tuyệt đối. Không ghi nhớ: hạn trượt, mỗi lần dùng được gia hạn.
  expires_at   timestamptz NOT NULL,
  user_agent   text,
  ip           text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- Đếm lần đăng nhập sai theo tên đăng nhập (kể cả tên không tồn tại, để không lộ tài khoản nào có thật).
CREATE TABLE login_throttle (
  key          text        PRIMARY KEY,
  fails        integer     NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
