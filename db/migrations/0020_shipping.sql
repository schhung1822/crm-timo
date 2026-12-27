-- Cước vận chuyển theo từng mã vải và công nợ vận chuyển.
--  * Đơn vị vận chuyển nằm chung bảng suppliers với nhà cung cấp vải, phân biệt bằng cột kind. Phiếu chi (payments)
--    dùng chung: supplier_id của phiếu là nhà cung cấp vải (trả tiền vải) hoặc đơn vị vận chuyển (trả cước).
--  * Mỗi đơn đặt hàng chọn một đơn vị vận chuyển (orders.carrier_id); mỗi dòng hàng ghi cước bằng tệ cho một ký
--    hoặc mét (order_lines.ship_cny), quy ra đồng theo tỷ giá của đơn (orders.fx_rate) như giá nhập.
-- Công nợ tính trong ứng dụng (lib/suppliers.ts): nợ nhà cung cấp = tiền vải các đơn đặt ở đó trừ các lần trả;
-- nợ vận chuyển = cước các đơn đi qua đơn vị đó trừ các lần trả.
-- Máy chủ bản mới vẫn chạy khi chưa có các cột này (xem `OPTIONAL` trong lib/server/book.ts): sổ vẫn mở và lưu
-- bình thường, chỉ là đơn vị vận chuyển và cước chưa lưu được.

-- Mọi dòng đang có là nhà cung cấp vải.
ALTER TABLE suppliers
  ADD COLUMN kind text NOT NULL DEFAULT 'fabric' CHECK (kind IN ('fabric', 'shipping'));

-- NULL = chưa chọn, đơn không có cước vận chuyển.
ALTER TABLE orders
  ADD COLUMN carrier_id integer REFERENCES suppliers DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX orders_carrier_idx ON orders (carrier_id);

-- Cước vận chuyển bằng tệ cho mỗi ký hoặc mét (cùng đơn vị với giá nhập); 0 = chưa ghi.
ALTER TABLE order_lines
  ADD COLUMN ship_cny double precision NOT NULL DEFAULT 0 CHECK (ship_cny >= 0);
