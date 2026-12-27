-- Tách đơn: khi hàng về trước, về sau, phần đã về được tách thành một đơn riêng để khách thanh toán trước.
-- Đơn tách ra ghi lại đơn gốc của nó (orders.split_from); mọi đơn tách từ cùng một đơn (kể cả tách tiếp từ đơn
-- đã tách) đều trỏ về cùng đơn gốc đó, nên cả nhóm tìm được bằng một cột. NULL = đơn thường, hoặc chính là đơn gốc.
-- Xoá đơn gốc thì các đơn tách ra thành đơn thường.
-- Máy chủ bản mới vẫn chạy khi chưa có cột này (xem `OPTIONAL` trong lib/server/book.ts): tách đơn vẫn làm được,
-- chỉ là liên kết về đơn gốc chưa lưu được.
ALTER TABLE orders
  ADD COLUMN split_from integer REFERENCES orders ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX orders_split_from_idx ON orders (split_from) WHERE split_from IS NOT NULL;
