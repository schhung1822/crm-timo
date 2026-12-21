-- Quyền của từng vai trò theo mục (Đặt hàng, Tồn kho, Công nợ…), do chủ xưởng chỉnh ở mục Tài khoản → Phân quyền.
-- Chỉ lưu những gì đã chỉnh; mục chưa có dòng nào dùng mặc định trong lib/permissions.ts. Chủ xưởng luôn toàn quyền nên không có ở đây.
CREATE TABLE role_permissions (
  role       text        NOT NULL CHECK (role IN ('accountant', 'warehouse', 'sales')),
  section    text        NOT NULL,
  level      text        NOT NULL CHECK (level IN ('none', 'view', 'edit')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role, section)
);
