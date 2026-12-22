-- Thu thập lead: quét bài mới ở các hội nhóm Facebook (qua Apify), cho AI (kie.ai) lọc ra bài đang cần mua hàng.
-- Các bảng này nằm ngoài sổ đồng bộ (/api/data): máy chủ tự ghi khi quét, trình duyệt đọc và sửa qua /api/leads.

-- Cài đặt quét. Một dòng duy nhất.
CREATE TABLE lead_settings (
  id               boolean     PRIMARY KEY DEFAULT true CHECK (id),
  enabled          boolean     NOT NULL DEFAULT false,
  -- Khung giờ quét trong ngày theo giờ Việt Nam: mốc đầu lúc start_hour:00, lặp lại mỗi interval_minutes, không quá end_hour:00.
  start_hour       smallint    NOT NULL DEFAULT 9 CHECK (start_hour BETWEEN 0 AND 23),
  end_hour         smallint    NOT NULL DEFAULT 22 CHECK (end_hour BETWEEN 1 AND 24),
  interval_minutes integer     NOT NULL DEFAULT 120 CHECK (interval_minutes BETWEEN 15 AND 720),
  -- Số bài mới nhất lấy ở mỗi hội nhóm trong một lượt quét
  posts_per_group  integer     NOT NULL DEFAULT 20 CHECK (posts_per_group BETWEEN 1 AND 100),
  -- Tự chia đều lead mới cho nhân viên Bán hàng; assign_to rỗng = mọi tài khoản Bán hàng đang hoạt động
  auto_assign      boolean     NOT NULL DEFAULT false,
  assign_to        bigint[]    NOT NULL DEFAULT '{}',
  -- Tên model trên kie.ai (nằm trong đường dẫn gọi API)
  model            text        NOT NULL DEFAULT 'gpt-5-2',
  -- Mô tả cơ sở bán gì, để AI biết bài nào là khách cần mua đúng mặt hàng. Rỗng = dùng câu mặc định trong mã.
  criteria         text        NOT NULL DEFAULT '',
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (end_hour > start_hour)
);
INSERT INTO lead_settings DEFAULT VALUES;

-- Hội nhóm đang theo dõi.
CREATE TABLE lead_sources (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  url             text        NOT NULL,
  -- Mã hoặc tên ngắn của nhóm trong link, để không thêm trùng một nhóm
  group_key       text        NOT NULL UNIQUE,
  name            text        NOT NULL DEFAULT '',
  active          boolean     NOT NULL DEFAULT true,
  last_scanned_at timestamptz,
  last_error      text,
  -- Số bài lấy về và số lead giữ lại ở lượt quét gần nhất
  last_found      integer,
  last_kept       integer,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Bài viết được giữ lại làm lead.
CREATE TABLE leads (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id   bigint      REFERENCES lead_sources (id) ON DELETE SET NULL,
  group_name  text        NOT NULL DEFAULT '',
  post_key    text        NOT NULL UNIQUE,
  post_url    text        NOT NULL,
  author      text        NOT NULL DEFAULT '',
  author_url  text        NOT NULL DEFAULT '',
  content     text        NOT NULL,
  -- AI tóm tắt khách cần gì
  summary     text        NOT NULL DEFAULT '',
  phones      text[]      NOT NULL DEFAULT '{}',
  posted_at   timestamptz,
  status      text        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'won', 'lost')),
  -- Người phụ trách. Không đặt khoá ngoài tới users, giống orders.staff_id: xoá tài khoản thì lead vẫn còn.
  staff_id    bigint,
  assigned_at timestamptz,
  note        text        NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX leads_created_idx ON leads (created_at DESC, id DESC);
CREATE INDEX leads_staff_idx ON leads (staff_id);
CREATE INDEX leads_status_idx ON leads (status);

-- Bài đã cho AI đọc (kể cả bài bị bỏ qua), để lượt sau không tốn tiền đọc lại và lead đã xoá không quay lại.
CREATE TABLE lead_seen (
  post_key text        PRIMARY KEY,
  verdict  text        NOT NULL,
  seen_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lead_seen_at_idx ON lead_seen (seen_at);

-- Nhật ký các lượt quét.
CREATE TABLE lead_runs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trigger     text        NOT NULL CHECK (trigger IN ('schedule', 'manual')),
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  groups      integer     NOT NULL DEFAULT 0,
  -- Số bài lấy về, số bài chưa từng đọc, số lead giữ lại
  scanned     integer     NOT NULL DEFAULT 0,
  fresh       integer     NOT NULL DEFAULT 0,
  kept        integer     NOT NULL DEFAULT 0,
  error       text
);
CREATE INDEX lead_runs_started_idx ON lead_runs (started_at DESC);
