-- Thông báo lead mới vào nhóm Zalo qua Zalo Bot. Khoá của bot nằm trong .env (ZALO_BOT_TOKEN), không lưu ở đây;
-- bảng chỉ giữ có bật hay không và mã cuộc trò chuyện (chat_id) của nhóm nhận thông báo.
ALTER TABLE lead_settings
  ADD COLUMN zalo_notify  boolean NOT NULL DEFAULT false,
  ADD COLUMN zalo_chat_id text    NOT NULL DEFAULT '';
