-- Nhiều kho và nhiều chi nhánh.
--  * Kho: mỗi cây vải nằm ở một kho. Nhập kho chọn kho nhận, mỗi phiếu xuất chỉ lấy hàng của một kho, tồn kho xem
--    riêng từng kho.
--  * Chi nhánh: mỗi đơn đặt hàng thuộc một chi nhánh (Hà Nội, Sài Gòn...).
-- Cả hai danh sách sửa ở Cài đặt và thêm được về sau. Mã (id) lấy tiếp từ bộ đếm chung app_state.seq_id như mọi bảng.
-- Máy chủ bản mới vẫn chạy khi chưa có các bảng và cột này (xem `OPTIONAL`, `OPTIONAL_TABLES` trong
-- lib/server/book.ts): sổ vẫn mở và lưu bình thường như chỉ có một kho, một chi nhánh.

CREATE TABLE branches (
  id   integer PRIMARY KEY,
  name text    NOT NULL CHECK (btrim(name) <> '')
);
CREATE UNIQUE INDEX branches_name_idx ON branches (lower(btrim(name)));

CREATE TABLE warehouses (
  id        integer PRIMARY KEY,
  name      text    NOT NULL CHECK (btrim(name) <> ''),
  -- Chi nhánh quản lý kho; NULL = kho dùng chung
  branch_id integer REFERENCES branches DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX warehouses_name_idx ON warehouses (lower(btrim(name)));

-- NULL ở các cột dưới đây = chưa ghi, ứng dụng tính là kho đầu danh sách / chi nhánh đầu danh sách.
-- Kho đang chứa cây; với cây đã xuất là kho đã xuất nó đi.
ALTER TABLE rolls   ADD COLUMN warehouse_id integer REFERENCES warehouses DEFERRABLE INITIALLY DEFERRED;
-- Kho nhận lô hàng của phiếu nhập.
ALTER TABLE imports ADD COLUMN warehouse_id integer REFERENCES warehouses DEFERRABLE INITIALLY DEFERRED;
-- Kho xuất hàng của phiếu xuất; NULL với phiếu chỉ có hàng giao thẳng.
ALTER TABLE slips   ADD COLUMN warehouse_id integer REFERENCES warehouses DEFERRABLE INITIALLY DEFERRED;
-- Chi nhánh nhận đơn.
ALTER TABLE orders  ADD COLUMN branch_id    integer REFERENCES branches   DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX rolls_warehouse_idx ON rolls (warehouse_id);
CREATE INDEX orders_branch_idx ON orders (branch_id);

-- Sổ đang có dữ liệu: khai báo sẵn 2 chi nhánh và 3 kho (đổi tên ở Cài đặt). Cơ sở dữ liệu mới tinh chưa có sổ
-- (app_state trống) thì không thêm gì: ứng dụng tự tạo hai danh sách này cùng lúc tạo sổ.
INSERT INTO branches (id, name)
SELECT s.seq_id + v.n, v.name
FROM app_state s, (VALUES (1, 'Hà Nội'), (2, 'Sài Gòn')) AS v (n, name);

INSERT INTO warehouses (id, name)
SELECT s.seq_id + 2 + v.n, v.name
FROM app_state s, (VALUES (1, 'Kho 1'), (2, 'Kho 2'), (3, 'Kho 3')) AS v (n, name);

-- Hàng, phiếu và đơn có từ trước chưa biết thuộc kho, chi nhánh nào: xếp hết vào kho đầu và chi nhánh đầu.
-- Cây thực tế nằm ở kho khác thì chuyển lại ở Tồn kho (Chuyển kho); đơn của chi nhánh khác thì sửa trong đơn.
UPDATE rolls   SET warehouse_id = (SELECT min(id) FROM warehouses);
UPDATE imports SET warehouse_id = (SELECT min(id) FROM warehouses);
UPDATE slips   SET warehouse_id = (SELECT min(id) FROM warehouses)
 WHERE EXISTS (
   SELECT 1 FROM slip_line_rolls r WHERE r.slip_id = slips.id AND r.roll_id IS NOT NULL
 );
UPDATE orders  SET branch_id = (SELECT min(id) FROM branches);

-- Bộ đếm mã nhảy qua 5 mã vừa cấp. Phiên bản sổ tăng 1 để các trình duyệt đang mở tải lại sổ trước khi lưu tiếp,
-- không cấp trùng mã và không ghi đè lên kho, chi nhánh vừa gán.
UPDATE app_state SET seq_id = seq_id + 5, rev = rev + 1;
