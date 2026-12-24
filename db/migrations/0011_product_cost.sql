-- Giá nhập của từng mã vải trong Bảng thông tin vải, ghi bằng tệ (¥) cho mỗi ký hoặc mét theo đúng cách
-- tính của giá bán (products.per). 0 = chưa ghi. Chỉ quản lý và kế toán được xem; máy chủ không gửi số này
-- cho vai trò khác và giữ nguyên nó khi vai trò khác lưu mã vải.
ALTER TABLE products ADD COLUMN cost_cny double precision NOT NULL DEFAULT 0 CHECK (cost_cny >= 0);
