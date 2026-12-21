-- Người phụ trách mỗi đơn đặt hàng (tài khoản đã lên đơn, chủ xưởng đổi được). NULL = chưa giao cho ai.
-- Không đặt khoá ngoài tới users: xoá tài khoản thì đơn vẫn còn, chỉ hiện "tài khoản đã xoá".
ALTER TABLE orders ADD COLUMN staff_id integer;
CREATE INDEX orders_staff_idx ON orders (staff_id);

-- Quy tắc xem dữ liệu do chủ xưởng bật ở Cài đặt. Một dòng duy nhất.
CREATE TABLE access_rules (
  id               boolean     PRIMARY KEY DEFAULT true CHECK (id),
  -- Nhân viên Bán hàng chỉ thấy (và chỉ sửa được) những đơn mình phụ trách
  sales_own_orders boolean     NOT NULL DEFAULT false,
  updated_at       timestamptz NOT NULL DEFAULT now()
);
INSERT INTO access_rules DEFAULT VALUES;
