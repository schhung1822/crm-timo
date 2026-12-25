-- Phân quyền theo từng tài liệu. Ai vào được mục Tài liệu cũng tạo được tài liệu; người tạo và chủ xưởng toàn
-- quyền với tài liệu đó. Ngoài quyền xem theo vai trò có sẵn (shared, roles) có thêm: xem theo từng người
-- (viewers), sửa theo vai trò (edit_roles) và sửa theo từng người (editors).
-- author_id NULL = tài liệu có từ trước khi có cột này: chỉ chủ xưởng quản lý. Cột mảng NULL = chưa cấp cho ai.
-- Không đặt khoá ngoài tới users, giống orders.staff_id: xoá tài khoản thì tài liệu vẫn còn.
-- Máy chủ bản mới vẫn chạy khi chưa có các cột này (xem `OPTIONAL` trong lib/server/book.ts): chủ xưởng vẫn soạn
-- và chia theo vai trò như cũ; nhân viên chưa tạo được tài liệu, và quyền theo từng người, quyền sửa chưa lưu được.
ALTER TABLE docs
  ADD COLUMN author_id  integer,
  ADD COLUMN viewers    integer[],
  ADD COLUMN edit_roles text[],
  ADD COLUMN editors    integer[];
