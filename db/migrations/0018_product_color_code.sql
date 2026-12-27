-- Mã màu riêng trong từng mã vải: số in trên thẻ màu của nhà cung cấp (01, 02... của thẻ W101), để gọi đúng màu
-- khi đặt hàng và để lần sau đọc lại cùng một thẻ không thêm trùng màu. NULL hoặc rỗng = chưa ghi.
-- Khác với mã #1, #2... của danh sách màu dùng chung (palette_colors.code): mã này chỉ có nghĩa trong một mã vải.
-- Máy chủ bản mới vẫn chạy khi chưa có cột này (xem `OPTIONAL` trong lib/server/book.ts): sổ vẫn mở và lưu
-- bình thường, chỉ là mã màu riêng của vải chưa lưu được.
ALTER TABLE product_colors ADD COLUMN code text;

-- Trong một mã vải, mỗi mã màu chỉ dùng cho một màu (không phân biệt hoa thường).
CREATE UNIQUE INDEX product_colors_code_idx
  ON product_colors (product_id, upper(btrim(code)))
  WHERE btrim(code) <> '';
