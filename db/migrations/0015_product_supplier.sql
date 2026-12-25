-- Nhà cung cấp thường nhập của từng mã vải trong Bảng thông tin vải; NULL = chưa chọn. Cũng như giá nhập tệ
-- (cost_cny), chỉ quản lý và kế toán được xem: máy chủ không gửi cho vai trò khác và giữ nguyên lựa chọn này
-- khi vai trò khác lưu mã vải. Xoá nhà cung cấp thì mã vải chỉ mất lựa chọn, không bị chặn.
-- Máy chủ bản mới vẫn chạy khi chưa có cột này (xem `OPTIONAL` trong lib/server/book.ts): sổ vẫn mở và lưu
-- bình thường, chỉ là nhà cung cấp chọn cho mã vải chưa lưu được.
ALTER TABLE products ADD COLUMN supplier_id integer REFERENCES suppliers ON DELETE SET NULL;
