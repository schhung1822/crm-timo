-- Ghi chú trong nhật ký đơn: ai ghi, và nhắc tới ai (gõ @ trong ô ghi chú). Người được nhắc nhận thông báo.
-- Không đặt khoá ngoài tới users, giống orders.staff_id: xoá tài khoản thì ghi chú vẫn còn.
-- Máy chủ bản mới vẫn chạy khi chưa có hai cột này (xem `OPTIONAL` trong lib/server/book.ts): thông báo vẫn gửi,
-- chỉ là tải lại trang thì ghi chú không còn tên người ghi và không còn tô nổi tên người được nhắc.
ALTER TABLE order_log
  ADD COLUMN author_id integer,
  ADD COLUMN mentions  integer[];
