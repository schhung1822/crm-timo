-- Lịch sử giá bán tham khảo của từng mã vải (Bảng thông tin vải): mỗi lần đổi giá hoặc đổi cách tính
-- (đ/kg, đ/m) là một dòng, dòng cũ trước, dòng mới sau. Giá hiện tại vẫn nằm ở products.price.
CREATE TABLE product_prices (
  product_id integer          NOT NULL REFERENCES products ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  position   integer          NOT NULL,
  at         timestamptz      NOT NULL,
  price      double precision NOT NULL CHECK (price >= 0),
  per        text             NOT NULL CHECK (per IN ('kg', 'm')),
  -- Tên hiển thị của người đổi giá lúc đó; rỗng khi không rõ.
  author     text             NOT NULL DEFAULT '',
  PRIMARY KEY (product_id, position)
);

-- Mã vải đã có giá từ trước: lấy giá đang dùng làm dòng đầu tiên của lịch sử.
INSERT INTO product_prices (product_id, position, at, price, per)
SELECT id, 0, now(), price, per FROM products WHERE price > 0;
