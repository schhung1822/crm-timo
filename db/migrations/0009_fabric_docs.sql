-- Bảng thông tin vải: mỗi mã vải có thêm thành phần, định lượng, giá bán tham khảo và ghi chú.
-- Bảng màu của từng vải vẫn là product_colors, tên màu lấy từ danh sách màu dùng chung (palette_colors).
ALTER TABLE products
  ADD COLUMN composition text             NOT NULL DEFAULT '',
  ADD COLUMN weight      text             NOT NULL DEFAULT '',
  ADD COLUMN price       double precision NOT NULL DEFAULT 0 CHECK (price >= 0),
  ADD COLUMN per         text             NOT NULL DEFAULT 'kg' CHECK (per IN ('kg', 'm')),
  ADD COLUMN note        text             NOT NULL DEFAULT '';

-- Tài liệu có hai dạng: tệp tải lên ('file', nội dung nằm ở bảng files) và tài liệu soạn ngay trên web
-- ('text', nội dung HTML nằm ở cột body).
ALTER TABLE docs
  ADD COLUMN kind text NOT NULL DEFAULT 'file' CHECK (kind IN ('file', 'text')),
  ADD COLUMN body text NOT NULL DEFAULT '' CHECK (length(body) <= 500000);
