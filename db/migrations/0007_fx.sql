-- Giá nhập bằng tệ (¥) và tỷ giá: dòng đơn ghi giá tệ, đơn ghi tỷ giá đã chốt và chi phí khác.
-- Cột cost (đồng) vẫn là giá dùng để tính nợ nhà cung cấp và lãi; có cost_cny thì cost = cost_cny × fx_rate.
ALTER TABLE settings    ADD COLUMN fx_rate    double precision NOT NULL DEFAULT 3600 CHECK (fx_rate > 0);
ALTER TABLE orders      ADD COLUMN fx_rate    double precision NOT NULL DEFAULT 0 CHECK (fx_rate >= 0),
                        ADD COLUMN fx_final   boolean          NOT NULL DEFAULT false,
                        ADD COLUMN other_cost double precision NOT NULL DEFAULT 0 CHECK (other_cost >= 0);
ALTER TABLE order_lines ADD COLUMN cost_cny   double precision NOT NULL DEFAULT 0 CHECK (cost_cny >= 0);
