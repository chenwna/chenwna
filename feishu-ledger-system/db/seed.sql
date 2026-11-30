-- 本地演示数据。线上环境请按实际组织架构配置，不要执行本文件。
SET app.user_id = 'ou_admin';

-- 1. 飞书用户快照
INSERT INTO app_user (
  open_id, name, email, department_ids, primary_department_id, primary_department_name,
  status, _created_by, _updated_by
) VALUES
  ('ou_admin', '管理员', 'admin@example.com', '["od_finance"]'::jsonb, 'od_finance', '财务部', 'active',
   ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile),
  ('ou_approver', '李四', 'lisi@example.com', '["od_finance"]'::jsonb, 'od_finance', '财务部', 'active',
   ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile),
  ('ou_member', '张三', 'zhangsan@example.com', '["od_market"]'::jsonb, 'od_market', '市场部', 'active',
   ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile),
  ('ou_member2', '王五', 'wangwu@example.com', '["od_tech"]'::jsonb, 'od_tech', '技术部', 'active',
   ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile)
ON CONFLICT (open_id) DO UPDATE SET
  name = EXCLUDED.name,
  email = EXCLUDED.email,
  department_ids = EXCLUDED.department_ids,
  primary_department_id = EXCLUDED.primary_department_id,
  primary_department_name = EXCLUDED.primary_department_name,
  _updated_at = CURRENT_TIMESTAMP;

-- 2. 角色绑定
INSERT INTO app_role_binding (role, subject_type, subject_id, subject_name, _created_by, _updated_by)
VALUES
  ('admin', 'user', 'ou_admin', '管理员', ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile),
  ('member', 'user', 'ou_admin', '管理员', ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile),
  ('approver', 'user', 'ou_approver', '李四', ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile),
  ('member', 'user', 'ou_approver', '李四', ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile),
  ('member', 'user', 'ou_member', '张三', ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile),
  ('member', 'user', 'ou_member2', '王五', ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile)
ON CONFLICT (role, subject_type, subject_id) DO NOTHING;

-- 3. 全局默认审批人
INSERT INTO approval_assignment (
  category_id, approver_open_id, approver_name, priority, enabled, _created_by, _updated_by
)
SELECT NULL, 'ou_approver', '李四', 0, TRUE,
       ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile
WHERE NOT EXISTS (
  SELECT 1 FROM approval_assignment
  WHERE category_id IS NULL AND approver_open_id = 'ou_approver'
);

-- 4. 演示台账
INSERT INTO ledger (
  ledger_no, category_id, occurred_date, amount,
  handler_id, handler_name, department_id, department_name,
  project, counterparty, remark, status,
  current_approver_id, current_approver_name,
  submitted_at, approved_at, rejected_at, voided_at,
  _created_by, _updated_by
) VALUES
  ('EXP-20261130-0001', (SELECT id FROM ledger_category WHERE code = 'expense'), CURRENT_DATE, 12800.50,
   'ou_member', '张三', 'od_market', '市场部', '华东区域数字化项目', '上海某某科技有限公司',
   '11月服务器采购', 'pending', 'ou_approver', '李四', CURRENT_TIMESTAMP, NULL, NULL, NULL,
   ROW('ou_member')::user_profile, ROW('ou_member')::user_profile),

  ('EXP-20261128-0002', (SELECT id FROM ledger_category WHERE code = 'expense'), CURRENT_DATE - 2, 3600.00,
   'ou_member', '张三', 'od_market', '市场部', '品牌发布会', '北京某某广告有限公司',
   '活动物料制作费', 'approved', NULL, NULL, CURRENT_TIMESTAMP - INTERVAL '2 day',
   CURRENT_TIMESTAMP - INTERVAL '1 day', NULL, NULL,
   ROW('ou_member')::user_profile, ROW('ou_approver')::user_profile),

  ('AST-20261125-0003', (SELECT id FROM ledger_category WHERE code = 'asset'), CURRENT_DATE - 5, 8999.00,
   'ou_member2', '王五', 'od_tech', '技术部', '研发设备采购', '深圳某某电子有限公司',
   '测试服务器一台', 'approved', NULL, NULL, CURRENT_TIMESTAMP - INTERVAL '5 day',
   CURRENT_TIMESTAMP - INTERVAL '4 day', NULL, NULL,
   ROW('ou_member2')::user_profile, ROW('ou_approver')::user_profile),

  ('CTR-20261120-0004', (SELECT id FROM ledger_category WHERE code = 'contract'), CURRENT_DATE - 10, 120000.00,
   'ou_member2', '王五', 'od_tech', '技术部', '年度云服务合同', '某某云计算有限公司',
   '2027 年度云资源框架合同', 'pending', 'ou_approver', '李四', CURRENT_TIMESTAMP - INTERVAL '3 day',
   NULL, NULL, NULL,
   ROW('ou_member2')::user_profile, ROW('ou_member2')::user_profile),

  ('PUR-20261118-0005', (SELECT id FROM ledger_category WHERE code = 'purchase'), CURRENT_DATE - 12, 24800.00,
   'ou_member', '张三', 'od_market', '市场部', '展会物料采购', '广州某某展览服务有限公司',
   '展位搭建与物料', 'rejected', NULL, NULL, CURRENT_TIMESTAMP - INTERVAL '6 day',
   NULL, CURRENT_TIMESTAMP - INTERVAL '5 day', NULL,
   ROW('ou_member')::user_profile, ROW('ou_approver')::user_profile),

  ('MTG-20261115-0006', (SELECT id FROM ledger_category WHERE code = 'meeting'), CURRENT_DATE - 15, 5800.00,
   'ou_member', '张三', 'od_market', '市场部', 'Q4 客户答谢会', '杭州某某酒店',
   '会议场地与餐饮', 'approved', NULL, NULL, CURRENT_TIMESTAMP - INTERVAL '15 day',
   CURRENT_TIMESTAMP - INTERVAL '14 day', NULL, NULL,
   ROW('ou_member')::user_profile, ROW('ou_approver')::user_profile),

  ('EXP-20261110-0007', (SELECT id FROM ledger_category WHERE code = 'expense'), CURRENT_DATE - 20, 980.00,
   'ou_member2', '王五', 'od_tech', '技术部', '技术分享会', '某某咖啡',
   '团队活动咖啡', 'draft', NULL, NULL, NULL, NULL, NULL, NULL,
   ROW('ou_member2')::user_profile, ROW('ou_member2')::user_profile),

  ('CTR-20261108-0008', (SELECT id FROM ledger_category WHERE code = 'contract'), CURRENT_DATE - 22, 56000.00,
   'ou_member', '张三', 'od_market', '市场部', '渠道合作协议', '深圳某某渠道公司',
   '渠道推广合作', 'voided', NULL, NULL, CURRENT_TIMESTAMP - INTERVAL '20 day',
   CURRENT_TIMESTAMP - INTERVAL '19 day', NULL, CURRENT_TIMESTAMP - INTERVAL '2 day',
   ROW('ou_member')::user_profile, ROW('ou_approver')::user_profile),

  ('PUR-20261105-0009', (SELECT id FROM ledger_category WHERE code = 'purchase'), CURRENT_DATE - 25, 15600.00,
   'ou_member2', '王五', 'od_tech', '技术部', '办公电脑采购', '北京某某科技有限公司',
   '研发笔记本 2 台', 'approved', NULL, NULL, CURRENT_TIMESTAMP - INTERVAL '25 day',
   CURRENT_TIMESTAMP - INTERVAL '24 day', NULL, NULL,
   ROW('ou_member2')::user_profile, ROW('ou_approver')::user_profile),

  ('AST-20261101-0010', (SELECT id FROM ledger_category WHERE code = 'asset'), CURRENT_DATE - 29, 2300.00,
   'ou_member', '张三', 'od_market', '市场部', '市场部显示器', '某某数码店',
   '设计显示器一台', 'rejected', NULL, NULL, CURRENT_TIMESTAMP - INTERVAL '28 day',
   NULL, CURRENT_TIMESTAMP - INTERVAL '27 day', NULL,
   ROW('ou_member')::user_profile, ROW('ou_approver')::user_profile),

  ('MTG-20261028-0011', (SELECT id FROM ledger_category WHERE code = 'meeting'), CURRENT_DATE - 33, 12800.00,
   'ou_member2', '王五', 'od_tech', '技术部', '年度技术峰会', '某某会展中心',
   '峰会门票与差旅', 'pending', 'ou_approver', '李四', CURRENT_TIMESTAMP - INTERVAL '1 day',
   NULL, NULL, NULL,
   ROW('ou_member2')::user_profile, ROW('ou_member2')::user_profile),

  ('EXP-20261025-0012', (SELECT id FROM ledger_category WHERE code = 'expense'), CURRENT_DATE - 36, 460.00,
   'ou_member', '张三', 'od_market', '市场部', '客户拜访', '某某餐饮',
   '客户接待餐费', 'draft', NULL, NULL, NULL, NULL, NULL, NULL,
   ROW('ou_member')::user_profile, ROW('ou_member')::user_profile)
ON CONFLICT (ledger_no) DO NOTHING;

-- 5. 审批流水
INSERT INTO approval_record (
  ledger_id, action, from_status, to_status, operator_id, operator_name, comment_text,
  _created_by, _updated_by
)
SELECT l.id, 'submit', 'draft', 'pending', (l._created_by).user_id, l.handler_name, NULL,
       ROW((l._created_by).user_id)::user_profile, ROW((l._created_by).user_id)::user_profile
FROM ledger l
WHERE l.status IN ('pending', 'approved', 'rejected', 'voided')
  AND NOT EXISTS (
    SELECT 1 FROM approval_record ar WHERE ar.ledger_id = l.id AND ar.action = 'submit'
  );

INSERT INTO approval_record (
  ledger_id, action, from_status, to_status, operator_id, operator_name, comment_text,
  _created_by, _updated_by
)
SELECT l.id, 'approve', 'pending', 'approved', 'ou_approver', '李四', '同意，资料齐全。',
       ROW('ou_approver')::user_profile, ROW('ou_approver')::user_profile
FROM ledger l
WHERE l.status IN ('approved', 'voided')
  AND NOT EXISTS (
    SELECT 1 FROM approval_record ar WHERE ar.ledger_id = l.id AND ar.action = 'approve'
  );

INSERT INTO approval_record (
  ledger_id, action, from_status, to_status, operator_id, operator_name, comment_text,
  _created_by, _updated_by
)
SELECT l.id, 'reject', 'pending', 'rejected', 'ou_approver', '李四', '金额与申请单不一致，请补充说明。',
       ROW('ou_approver')::user_profile, ROW('ou_approver')::user_profile
FROM ledger l
WHERE l.status = 'rejected'
  AND NOT EXISTS (
    SELECT 1 FROM approval_record ar WHERE ar.ledger_id = l.id AND ar.action = 'reject'
  );

INSERT INTO approval_record (
  ledger_id, action, from_status, to_status, operator_id, operator_name, comment_text,
  _created_by, _updated_by
)
SELECT l.id, 'void', 'approved', 'voided', 'ou_admin', '管理员', '合同终止，台账作废。',
       ROW('ou_admin')::user_profile, ROW('ou_admin')::user_profile
FROM ledger l
WHERE l.status = 'voided'
  AND NOT EXISTS (
    SELECT 1 FROM approval_record ar WHERE ar.ledger_id = l.id AND ar.action = 'void'
  );

-- 6. 变更历史（为演示数据补一条创建记录）
INSERT INTO ledger_change (
  ledger_id, action, after_data, operator_id, operator_name, _created_by, _updated_by
)
SELECT
  l.id,
  'create',
  jsonb_build_object(
    'ledgerNo', l.ledger_no,
    'amount', l.amount,
    'status', l.status
  ),
  (l._created_by).user_id,
  l.handler_name,
  ROW((l._created_by).user_id)::user_profile,
  ROW((l._created_by).user_id)::user_profile
FROM ledger l
WHERE NOT EXISTS (
  SELECT 1 FROM ledger_change lc WHERE lc.ledger_id = l.id
);

-- 7. 避免后续自动编号与演示编号冲突
SELECT setval('ledger_no_seq', 100, true);
