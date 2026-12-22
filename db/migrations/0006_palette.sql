-- Danh sách màu dùng chung: mỗi màu có mã (#1, #2...), tên và màu hiển thị.
-- Cây, phiếu, đơn vẫn lưu theo tên màu nên tên trong bảng này là duy nhất (không phân biệt hoa thường).
CREATE TABLE palette_colors (
  id   integer PRIMARY KEY,
  code integer NOT NULL CHECK (code > 0) UNIQUE DEFERRABLE INITIALLY DEFERRED,
  name text    NOT NULL CHECK (btrim(name) <> ''),
  hex  text    NOT NULL
);
CREATE UNIQUE INDEX palette_colors_name_idx ON palette_colors (lower(btrim(name)));

-- Dựng sẵn danh sách từ những màu sổ đang dùng, ưu tiên màu hiển thị đã đặt ở từng mã hàng.
-- Mã id lấy tiếp từ bộ đếm chung của sổ; mã màu đánh số 1, 2, 3... theo thứ tự chữ cái.
WITH used AS (
  SELECT btrim(name) AS name, hex, 1 AS pri FROM product_colors
  UNION ALL SELECT btrim(color), '#8c9490', 2 FROM rolls
  UNION ALL SELECT btrim(color), '#8c9490', 2 FROM slip_lines
  UNION ALL SELECT btrim(color), '#8c9490', 2 FROM order_lines
  UNION ALL SELECT btrim(color), '#8c9490', 2 FROM return_items
), firsts AS (
  SELECT DISTINCT ON (lower(name)) name, hex
  FROM used
  WHERE name <> ''
  ORDER BY lower(name), pri
), numbered AS (
  SELECT row_number() OVER (ORDER BY lower(name))::integer AS n, name, hex FROM firsts
)
INSERT INTO palette_colors (id, code, name, hex)
SELECT COALESCE((SELECT seq_id FROM app_state), 0) + n, n, name, hex FROM numbered;

UPDATE app_state SET seq_id = seq_id + (SELECT count(*) FROM palette_colors);
