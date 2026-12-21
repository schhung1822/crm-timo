-- CRM TIMO: lược đồ ban đầu.
--
-- Quy ước:
--  * Mọi khoá ngoại và ràng buộc UNIQUE đều DEFERRABLE INITIALLY DEFERRED: kiểm tra lúc COMMIT,
--    nên một lần lưu có thể xoá/sửa/thêm các dòng liên quan theo thứ tự nào cũng được.
--  * Số ký và tiền dùng double precision để lưu đúng giá trị mà ứng dụng tính (JavaScript number).
--  * Mã (id) do ứng dụng cấp từ bộ đếm app_state.seq_id, không dùng SERIAL.

-- ---------------------------------------------------------------------------
-- Trạng thái chung
-- ---------------------------------------------------------------------------

-- Đúng một dòng. rev tăng 1 sau mỗi lần lưu; ứng dụng dùng nó để phát hiện hai máy lưu chồng nhau.
CREATE TABLE app_state (
  id          boolean     PRIMARY KEY DEFAULT true CHECK (id),
  rev         integer     NOT NULL,
  sample      boolean     NOT NULL,
  seq_id      integer     NOT NULL,
  seq_slip    integer     NOT NULL,
  seq_receipt integer     NOT NULL,
  seq_ret     integer     NOT NULL,
  seq_import  integer     NOT NULL,
  seq_order   integer     NOT NULL,
  seq_payment integer     NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Thông tin cơ sở, đúng một dòng.
CREATE TABLE settings (
  id        boolean          PRIMARY KEY DEFAULT true CHECK (id),
  shop_name text             NOT NULL,
  phone     text             NOT NULL,
  address   text             NOT NULL,
  low_rolls integer          NOT NULL CHECK (low_rolls >= 0),
  core      double precision NOT NULL CHECK (core >= 0),
  slip_note text             NOT NULL
);

-- ---------------------------------------------------------------------------
-- Danh mục
-- ---------------------------------------------------------------------------

CREATE TABLE customers (
  id      integer          PRIMARY KEY,
  name    text             NOT NULL,
  phone   text             NOT NULL DEFAULT '',
  address text             NOT NULL DEFAULT '',
  note    text             NOT NULL DEFAULT '',
  -- Nợ đầu kỳ; âm nếu xưởng đang nợ khách.
  opening double precision NOT NULL DEFAULT 0
);

CREATE TABLE suppliers (
  id    integer PRIMARY KEY,
  name  text    NOT NULL,
  phone text    NOT NULL DEFAULT '',
  note  text    NOT NULL DEFAULT ''
);

CREATE TABLE labels (
  id   integer PRIMARY KEY,
  name text    NOT NULL,
  hex  text    NOT NULL
);

CREATE TABLE products (
  id     integer  PRIMARY KEY,
  code   text     NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  fabric text     NOT NULL,
  width  text     NOT NULL DEFAULT '',
  -- Mã ảnh trong bảng photos (hoặc data URI với ảnh mẫu)
  photos text[]   NOT NULL DEFAULT '{}'
);

CREATE TABLE product_colors (
  product_id integer NOT NULL REFERENCES products ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  position   integer NOT NULL,
  name       text    NOT NULL,
  hex        text    NOT NULL,
  PRIMARY KEY (product_id, position)
);

-- ---------------------------------------------------------------------------
-- Đơn đặt hàng
-- ---------------------------------------------------------------------------

CREATE TABLE orders (
  id          integer          PRIMARY KEY,
  no          text             NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  -- Tên khách lúc lưu đơn; luôn khớp customers.name của customer_id
  customer    text             NOT NULL,
  customer_id integer          NOT NULL REFERENCES customers DEFERRABLE INITIALLY DEFERRED,
  -- NULL = lấy hàng có sẵn trong kho, không đặt nhà cung cấp
  supplier_id integer          REFERENCES suppliers DEFERRABLE INITIALLY DEFERRED,
  payer       text             NOT NULL CHECK (payer IN ('shop', 'customer')),
  date        date             NOT NULL,
  stage       text             NOT NULL CHECK (stage IN ('new', 'reported', 'gathered', 'arrived', 'done')),
  deposit     double precision NOT NULL DEFAULT 0,
  note        text             NOT NULL DEFAULT '',
  photos      text[]           NOT NULL DEFAULT '{}'
);
CREATE INDEX orders_customer_idx ON orders (customer_id);
CREATE INDEX orders_supplier_idx ON orders (supplier_id);

CREATE TABLE order_lines (
  order_id integer          NOT NULL REFERENCES orders ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  position integer          NOT NULL,
  product  text             NOT NULL,
  color    text             NOT NULL DEFAULT '',
  qty      double precision NOT NULL,
  unit     text             NOT NULL CHECK (unit IN ('roll', 'kg', 'm')),
  price    double precision NOT NULL DEFAULT 0,
  -- Giá nhập từ nhà cung cấp; 0 = chưa có
  cost     double precision NOT NULL DEFAULT 0,
  -- Đơn giá tính theo ký hay theo mét
  per      text             NOT NULL CHECK (per IN ('kg', 'm')),
  -- Số ký hoặc mét thực về; 0 = chưa có
  actual   double precision NOT NULL DEFAULT 0,
  PRIMARY KEY (order_id, position)
);

CREATE TABLE order_labels (
  order_id integer NOT NULL REFERENCES orders ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  position integer NOT NULL,
  label_id integer NOT NULL REFERENCES labels ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (order_id, position)
);

-- Nhật ký đơn: mỗi dòng là một lần đổi trạng thái, một ghi chú, hoặc ảnh xác minh của một chặng.
CREATE TABLE order_log (
  order_id integer     NOT NULL REFERENCES orders ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  position integer     NOT NULL,
  at       timestamptz NOT NULL,
  stage    text        CHECK (stage IN ('new', 'reported', 'gathered', 'arrived', 'done')),
  text     text,
  proof    text        CHECK (proof IN ('new', 'reported', 'gathered', 'arrived', 'done')),
  photos   text[],
  PRIMARY KEY (order_id, position)
);

-- ---------------------------------------------------------------------------
-- Phiếu xuất và kho
-- ---------------------------------------------------------------------------

CREATE TABLE slips (
  id          integer          PRIMARY KEY,
  no          text             NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  customer_id integer          NOT NULL REFERENCES customers DEFERRABLE INITIALLY DEFERRED,
  date        date             NOT NULL,
  total       double precision NOT NULL,
  -- Đơn đặt hàng mà phiếu này giao, nếu có
  order_id    integer          REFERENCES orders DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX slips_customer_idx ON slips (customer_id);
CREATE INDEX slips_order_idx ON slips (order_id);

CREATE TABLE slip_lines (
  slip_id    integer          NOT NULL REFERENCES slips ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  position   integer          NOT NULL,
  -- NULL = hàng giao thẳng, không qua kho
  product_id integer          REFERENCES products DEFERRABLE INITIALLY DEFERRED,
  label      text             NOT NULL,
  color      text             NOT NULL DEFAULT '',
  price      double precision NOT NULL,
  -- Số ký lõi trừ ở mỗi cây trước khi tính tiền
  core       double precision NOT NULL DEFAULT 0,
  PRIMARY KEY (slip_id, position)
);

CREATE TABLE slip_line_rolls (
  slip_id  integer          NOT NULL,
  line     integer          NOT NULL,
  position integer          NOT NULL,
  -- Cố ý không có khoá ngoại: phiếu là chứng từ lịch sử, còn cây vải có thể được xoá khỏi kho
  -- sau khi trả hàng nhập lại. NULL = hàng giao thẳng.
  roll_id  integer,
  kg       double precision NOT NULL,
  PRIMARY KEY (slip_id, line, position),
  FOREIGN KEY (slip_id, line) REFERENCES slip_lines ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE rolls (
  id         integer          PRIMARY KEY,
  product_id integer          NOT NULL REFERENCES products DEFERRABLE INITIALLY DEFERRED,
  color      text             NOT NULL,
  kg         double precision NOT NULL CHECK (kg > 0),
  lot        text             NOT NULL DEFAULT '',
  date       date             NOT NULL,
  -- NULL = cây còn trong kho
  slip_id    integer          REFERENCES slips DEFERRABLE INITIALLY DEFERRED,
  -- Đơn đặt hàng đang giữ cây này; NULL = hàng bán tự do
  order_id   integer          REFERENCES orders DEFERRABLE INITIALLY DEFERRED,
  -- Giá nhập mỗi ký; 0 = chưa biết
  cost       double precision NOT NULL DEFAULT 0
);
CREATE INDEX rolls_product_idx ON rolls (product_id);
CREATE INDEX rolls_slip_idx ON rolls (slip_id);
CREATE INDEX rolls_order_idx ON rolls (order_id);

CREATE TABLE imports (
  id         integer          PRIMARY KEY,
  no         text             NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  product_id integer          NOT NULL REFERENCES products DEFERRABLE INITIALLY DEFERRED,
  date       date             NOT NULL,
  rolls      integer          NOT NULL,
  kg         double precision NOT NULL,
  note       text             NOT NULL DEFAULT ''
);

-- ---------------------------------------------------------------------------
-- Công nợ khách hàng
-- ---------------------------------------------------------------------------

CREATE TABLE receipts (
  id          integer          PRIMARY KEY,
  no          text             NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  customer_id integer          NOT NULL REFERENCES customers DEFERRABLE INITIALLY DEFERRED,
  date        date             NOT NULL,
  amount      double precision NOT NULL,
  method      text             NOT NULL CHECK (method IN ('cash', 'bank')),
  note        text             NOT NULL DEFAULT '',
  -- Khác NULL khi đây là tiền cọc của một đơn đặt hàng
  order_id    integer          REFERENCES orders DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX receipts_customer_idx ON receipts (customer_id);

CREATE TABLE customer_returns (
  id          integer          PRIMARY KEY,
  no          text             NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  customer_id integer          NOT NULL REFERENCES customers DEFERRABLE INITIALLY DEFERRED,
  date        date             NOT NULL,
  -- NULL = giảm trừ công nợ, không gắn với phiếu xuất nào
  slip_id     integer          REFERENCES slips DEFERRABLE INITIALLY DEFERRED,
  amount      double precision NOT NULL,
  restocked   boolean          NOT NULL DEFAULT false,
  note        text             NOT NULL DEFAULT ''
);
CREATE INDEX customer_returns_customer_idx ON customer_returns (customer_id);

CREATE TABLE return_items (
  return_id integer          NOT NULL REFERENCES customer_returns ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  position  integer          NOT NULL,
  -- Vị trí dòng và cây trong phiếu xuất gốc; roll = NULL là cắt trả ký lẻ
  line      integer          NOT NULL,
  roll      integer,
  label     text             NOT NULL,
  color     text             NOT NULL DEFAULT '',
  kg        double precision NOT NULL,
  price     double precision NOT NULL,
  PRIMARY KEY (return_id, position)
);

-- ---------------------------------------------------------------------------
-- Công nợ nhà cung cấp
-- ---------------------------------------------------------------------------

CREATE TABLE payments (
  id          integer          PRIMARY KEY,
  no          text             NOT NULL UNIQUE DEFERRABLE INITIALLY DEFERRED,
  supplier_id integer          NOT NULL REFERENCES suppliers DEFERRABLE INITIALLY DEFERRED,
  order_id    integer          REFERENCES orders DEFERRABLE INITIALLY DEFERRED,
  date        date             NOT NULL,
  amount      double precision NOT NULL,
  -- Ai bỏ tiền trả nhà cung cấp
  source      text             NOT NULL CHECK (source IN ('shop', 'customer')),
  method      text             NOT NULL CHECK (method IN ('cash', 'bank')),
  note        text             NOT NULL DEFAULT ''
);
CREATE INDEX payments_supplier_idx ON payments (supplier_id);

-- ---------------------------------------------------------------------------
-- Tài liệu, ảnh và tệp
-- ---------------------------------------------------------------------------

CREATE TABLE docs (
  id        integer PRIMARY KEY,
  name      text    NOT NULL,
  note      text    NOT NULL DEFAULT '',
  file_name text    NOT NULL,
  type      text    NOT NULL,
  size      integer NOT NULL,
  -- Mã trong bảng files, hoặc data URI với tài liệu mẫu
  file_id   text    NOT NULL,
  -- Tài liệu chung: vai trò nào cũng đọc được
  shared    boolean NOT NULL DEFAULT false,
  roles     text[]  NOT NULL DEFAULT '{}',
  date      date    NOT NULL
);

-- Ảnh phiếu và ảnh mã hàng đã thu nhỏ: bản xem và bản nhỏ cho thẻ.
CREATE TABLE photos (
  id         text        PRIMARY KEY,
  "full"     bytea       NOT NULL,
  thumb      bytea       NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Nội dung tệp tài liệu.
CREATE TABLE files (
  id         text        PRIMARY KEY,
  type       text        NOT NULL,
  data       bytea       NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
