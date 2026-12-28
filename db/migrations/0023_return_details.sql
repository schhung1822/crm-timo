-- Trả hàng chi tiết: lý do, kho nhận lại, và từng món về tồn kho thành cây nào.
-- Máy chủ bản mới vẫn chạy khi chưa có các cột này (xem `OPTIONAL` trong lib/server/book.ts): hàng vẫn về kho, chỉ
-- không lưu được lý do, kho nhận và dấu "khách trả" trên cây.
ALTER TABLE customer_returns
  ADD COLUMN reason       text,
  -- Kho nhận lại hàng; NULL = không nhập kho, hoặc phiếu ghi trước khi có cột này
  ADD COLUMN warehouse_id integer REFERENCES warehouses DEFERRABLE INITIALLY DEFERRED;

-- Cây trong kho nhận lại món này: chính cây đã bán, hoặc cây lẻ mới. NULL = không nhập kho.
-- Cố ý không có khoá ngoại, như slip_line_rolls.roll_id: phiếu là chứng từ, còn cây có thể bị xoá khỏi kho sau đó.
ALTER TABLE return_items ADD COLUMN roll_id integer;

-- Phiếu cũ có nhập lại kho: cây về kho chính là cây trên phiếu xuất gốc.
UPDATE return_items i SET roll_id = s.roll_id
  FROM customer_returns r, slip_line_rolls s
 WHERE r.id = i.return_id AND r.restocked AND i.roll IS NOT NULL
   AND s.slip_id = r.slip_id AND s.line = i.line AND s.position = i.roll;

-- Các máy đang mở tải lại sổ để có các trường mới.
UPDATE app_state SET rev = rev + 1 WHERE EXISTS (SELECT 1 FROM customer_returns);
