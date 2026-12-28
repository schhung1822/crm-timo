-- Số của đơn tách: DH0013 tách ra thì thành DH0013A và DH0013B, thay cho việc đơn mới lấy số đơn kế tiếp.
-- Đổi số các đơn đã tách từ trước theo cách mới: đơn gốc là A, các đơn tách ra theo thứ tự là B, C…
-- Sổ chưa có đơn tách nào thì tệp này không đổi gì.
WITH parts AS (
  SELECT o.id, root.no AS base,
         row_number() OVER (PARTITION BY root.id ORDER BY (o.id <> root.id), o.id)::int AS n
    FROM orders o
    JOIN orders root ON root.id = COALESCE(o.split_from, o.id)
   WHERE root.no ~ '[0-9]$'
     AND EXISTS (SELECT 1 FROM orders c WHERE c.split_from = root.id)
)
UPDATE orders o SET no = parts.base || chr(64 + parts.n)
  FROM parts WHERE parts.id = o.id AND parts.n <= 26;

-- Các máy đang mở tải lại sổ để thấy số mới.
UPDATE app_state SET rev = rev + 1 WHERE EXISTS (SELECT 1 FROM orders WHERE split_from IS NOT NULL);
