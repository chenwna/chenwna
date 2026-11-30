-- 库存管理台账系统 · H2 演示种子数据（幂等）
-- 演示账号：admin / 123456（管理员），staff / 123456（普通员工）

MERGE INTO department (id, name, status, version) KEY(id) VALUES
 (1001, '行政部', 'ACTIVE', 0),
 (1002, '仓储部', 'ACTIVE', 0),
 (1003, '生产部', 'ACTIVE', 0),
 (1004, '质量部', 'ACTIVE', 0);

MERGE INTO sys_user (id, username, password_hash, display_name, role, department_id, status, failed_attempts, must_change_password, version) KEY(id) VALUES
 (2001, 'admin', '$2b$10$GOCHeoUTueCkFmnKAtrTN.dd2Fmjdd7dCifWigbiHQ1wTsEfpRFtS', '系统管理员', 'ADMIN', 1002, 'ACTIVE', 0, FALSE, 0),
 (2002, 'staff', '$2b$10$GOCHeoUTueCkFmnKAtrTN.dd2Fmjdd7dCifWigbiHQ1wTsEfpRFtS', '普通员工', 'STAFF', 1001, 'ACTIVE', 0, FALSE, 0);

MERGE INTO goods (id, sku, barcode, name, department_id, spec, main_unit, min_unit, conversion_rate, location, unit_price, supplier, inbound_date, shelf_life_days, status, version) KEY(id) VALUES
 (3001, 'PAPER-001', '6901234567890', 'A4复印纸', 1001, '500张/包', '箱', '包', 24, 'A-01', 120.00, '晨光文具', DATE '2026-01-10', 365, 'IN_STOCK', 0),
 (3002, 'PEN-001', '6901234567891', '中性笔', 1001, '0.5mm', '箱', '盒', 24, 'A-02', 240.00, '得力', DATE '2026-02-01', 730, 'IN_STOCK', 0),
 (3003, 'MILK-001', '6901234567892', '纯牛奶', 1003, '250ml*24', '箱', '包', 24, 'B-01', 96.00, '蒙牛', DATE '2026-03-01', 180, 'IN_STOCK', 0),
 (3004, 'OLD-001', NULL, '过期试剂', 1003, '100ml', '箱', '件', 10, 'C-01', 50.00, '试剂公司', DATE '2025-01-01', 365, 'IN_STOCK', 0),
 (3005, 'TRANS-001', NULL, '打印硒鼓', 1002, '通用型', '箱', '个', 6, 'A-03', 600.00, '惠普', DATE '2026-04-01', 1095, 'IN_STOCK', 0),
 (3006, 'COUNT-001', NULL, '打包带', 1002, '50mm', '箱', '卷', 12, 'A-04', 80.00, '包装材料厂', DATE '2026-05-01', 730, 'IN_STOCK', 0),
 (3007, 'DEL-001', NULL, '待删除样品', 1002, '标准', '件', NULL, 1, 'D-01', 1.00, '样品供应商', DATE '2026-06-01', 365, 'DISABLED', 0),
 (3008, 'HIST-001', NULL, '历史流水样品', 1002, '标准', '箱', '包', 24, 'A-05', 30.00, '样品供应商', DATE '2026-01-01', 365, 'DISABLED', 0),
 (3009, 'DISP-001', NULL, '展示测试品', 1001, '标准', '箱', '包', 24, 'A-06', 10.00, '展示供应商', DATE '2026-01-01', 730, 'IN_STOCK', 0);

-- 货物图片：演示环境默认无图；可在货物编辑页上传后写入 goods_image。

MERGE INTO batch (id, goods_id, batch_no, production_date, expiry_date, inbound_qty, current_qty, location, status, version) KEY(id) VALUES
 (4001, 3001, 'P20260110', DATE '2026-01-10', DATE '2027-06-30', 2.083333333, 2.083333333, 'A-01', 'NORMAL', 0),
 (4002, 3002, 'P20260201', DATE '2026-02-01', DATE '2027-12-31', 5.000000, 5.000000, 'A-02', 'NORMAL', 0),
 (4003, 3003, 'M20260301A', DATE '2026-03-01', DATE '2026-12-10', 2.000000, 2.000000, 'B-01', 'EXPIRING', 0),
 (4004, 3003, 'M20260301B', DATE '2026-03-01', DATE '2027-03-01', 3.000000, 3.000000, 'B-01', 'NORMAL', 0),
 (4005, 3004, 'OLD2025', DATE '2025-01-01', DATE '2026-11-20', 4.000000, 4.000000, 'C-01', 'EXPIRED', 0),
 (4006, 3005, 'T20260401', DATE '2026-04-01', DATE '2028-01-01', 10.000000, 10.000000, 'A-03', 'NORMAL', 0),
 (4007, 3006, 'C20260501', DATE '2026-05-01', DATE '2028-01-01', 10.000000, 10.000000, 'A-04', 'NORMAL', 0),
 (4008, 3009, 'D20260101', DATE '2026-01-01', DATE '2028-05-01', 60.000000, 60.000000, 'A-06', 'NORMAL', 0),
 (4009, 3008, 'H20260101', DATE '2026-01-01', DATE '2027-01-01', 5.000000, 0.000000, 'A-05', 'NORMAL', 0);

MERGE INTO stock (id, goods_id, location, qty, version) KEY(id) VALUES
 (6001, 3001, 'A-01', 2.083333333, 0),
 (6002, 3002, 'A-02', 5.000000, 0),
 (6003, 3003, 'B-01', 5.000000, 0),
 (6004, 3004, 'C-01', 4.000000, 0),
 (6005, 3005, 'A-03', 10.000000, 0),
 (6006, 3006, 'A-04', 10.000000, 0),
 (6007, 3009, 'A-06', 60.000000, 0);

MERGE INTO stock_flow (id, biz_type, biz_id, goods_id, goods_name, main_unit, before_qty, after_qty, change_qty, batch_no, location, operator_id, operator_name, reason, created_at) KEY(id) VALUES
 (5001, 'INBOUND', 9001, 3008, '历史流水样品', '箱', 0.000000, 5.000000, 5.000000, 'H20260101', 'A-05', 2001, '系统管理员', '期初建账', TIMESTAMP '2026-01-05 09:00:00'),
 (5002, 'OUTBOUND', 9002, 3008, '历史流水样品', '箱', 5.000000, 0.000000, -5.000000, 'H20260101', 'A-05', 2001, '系统管理员', '历史领用', TIMESTAMP '2026-06-01 10:00:00');

MERGE INTO sys_setting (setting_key, setting_value) KEY(setting_key) VALUES
 ('expiring_days', '30'),
 ('system_name', '库存管理台账系统'),
 ('sync_poll_seconds', '3');

MERGE INTO sync_state (id, version) KEY(id) VALUES (1, 1);
