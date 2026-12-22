-- Thông tin in thêm ở đầu phiếu (dòng giới thiệu, cơ sở 2, logo riêng) và tài khoản nhận tiền để in mã QR chuyển khoản.
ALTER TABLE settings
  ADD COLUMN tagline      text NOT NULL DEFAULT '',
  ADD COLUMN address2     text NOT NULL DEFAULT '',
  ADD COLUMN phone2       text NOT NULL DEFAULT '',
  ADD COLUMN logo         text NOT NULL DEFAULT '',
  ADD COLUMN bank_bin     text NOT NULL DEFAULT '',
  ADD COLUMN bank_account text NOT NULL DEFAULT '',
  ADD COLUMN bank_holder  text NOT NULL DEFAULT '';
