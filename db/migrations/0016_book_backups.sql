-- Bản sao của cả sổ giữ ngay trên máy chủ. Trước mỗi lần thay cả sổ (xoá hết, nạp dữ liệu mẫu, khôi phục bản
-- cũ), chủ xưởng phải nhập lại mật khẩu và máy chủ chụp lại sổ đang có vào đây, phòng khi bấm nhầm hoặc có
-- người cố ý xoá. Bảng này nằm ngoài sổ đồng bộ (/api/data) nên xoá sổ không đụng tới nó, và giao diện không
-- có chỗ nào xoá từng bản: bản cũ chỉ tự dọn theo hạn (xem lib/server/backups.ts).
-- Máy chủ bản mới vẫn chạy khi chưa có bảng này: sổ mở và lưu bình thường, chỉ riêng việc thay cả sổ bị từ
-- chối cho tới khi chạy migration.
CREATE TABLE book_backups (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- Việc sắp làm lúc chụp: wipe (xoá hết), sample (nạp dữ liệu mẫu), restore (khôi phục bản khác)
  reason       text        NOT NULL CHECK (reason IN ('wipe', 'sample', 'restore')),
  -- Người đã nhập mật khẩu. Giữ cả tên lúc đó vì tài khoản có thể bị xoá về sau.
  user_id      bigint      REFERENCES users (id) ON DELETE SET NULL,
  user_name    text        NOT NULL DEFAULT '',
  -- Phiên đăng nhập đã nhập đúng mật khẩu, và lúc nhập. Lần lưu thay cả sổ chỉ được nhận khi phiên gửi nó
  -- vừa nhập mật khẩu và đã có bản chụp của đúng phiên bản sổ sắp bị thay (cột rev).
  session_id   text,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  -- Phiên bản của sổ (app_state.rev) lúc chụp
  rev          integer     NOT NULL,
  -- Số dòng từng phần, để danh sách bản sao lưu hiện được mà không phải đọc cả sổ
  counts       jsonb       NOT NULL,
  -- Cả sổ, đúng dạng máy khách nhận từ /api/data khi chủ xưởng mở. Kiểu json (không phải jsonb) để giữ nguyên
  -- từng chữ, kể cả thứ tự các trường: đây là bản sao, không phải thứ để truy vấn.
  data         json        NOT NULL,
  -- Mã ảnh và mã tệp mà sổ này dùng. Ảnh và tệp vẫn nằm ở bảng photos, files; còn bản sao lưu nào nhắc tới
  -- thì chưa bị xoá, nên khôi phục là có lại đủ ảnh mà không phải chép ảnh thành hai bản.
  photo_ids    text[]      NOT NULL DEFAULT '{}',
  file_ids     text[]      NOT NULL DEFAULT '{}'
);
CREATE INDEX book_backups_rev_idx ON book_backups (rev);
