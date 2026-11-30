-- ============================================================
-- 飞书内部台账管理系统 · 数据库初始化脚本
-- 目标库：飞书妙搭（Miaoda）full_stack 应用 PostgreSQL
-- 平台规范：
--   1) 业务表裸表名，不使用 public. 前缀
--   2) 每张表包含 _created_at/_created_by/_updated_at/_updated_by 四个审计列
--   3) 每张表启用 RLS，并创建 service_role 旁路 + 3 条 authenticated 策略
--   4) 人员字段使用平台内置复合类型 user_profile
--   5) JSONB 字段用 COMMENT ON COLUMN ... IS '@type ...' 声明类型
-- 执行方式：
--   lark-cli apps +db-execute --app-id <app_id> --environment dev \
--     --file ./db/schema.sql --yes
-- 说明：本脚本是首次初始化脚本；后续变更请使用新的迁移文件，不要重复执行
--       CREATE POLICY 语句（同名 policy 已存在会报错）。
-- ============================================================

BEGIN;

-- 台账编号全局序列：保证并发下编号唯一
CREATE SEQUENCE IF NOT EXISTS ledger_no_seq START 1 INCREMENT 1;

-- ------------------------------------------------------------
-- 1. 飞书用户快照（由通讯录同步任务维护）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_user (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  open_id varchar(64) NOT NULL,
  union_id varchar(64),
  name varchar(100) NOT NULL,
  email varchar(255),
  mobile varchar(50),
  avatar_url text,
  department_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  primary_department_id varchar(64),
  primary_department_name varchar(200),
  status varchar(20) NOT NULL DEFAULT 'active',
  synced_at TIMESTAMP(3) WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  CONSTRAINT ck_app_user_status CHECK (status IN ('active', 'resigned'))
);

ALTER TABLE app_user ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON app_user
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON app_user
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON app_user
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON app_user
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE UNIQUE INDEX uk_app_user_open_id ON app_user (open_id);
CREATE INDEX idx_app_user_name ON app_user (lower(name));
CREATE INDEX idx_app_user_department ON app_user (primary_department_id);

COMMENT ON TABLE app_user IS '飞书用户/部门成员快照，用于经办人选择与部门校验';
COMMENT ON COLUMN app_user.open_id IS '飞书 open_id';
COMMENT ON COLUMN app_user.department_ids IS '@type string[]';

-- ------------------------------------------------------------
-- 2. 应用角色绑定（管理员/审批人/普通成员）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_role_binding (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role varchar(20) NOT NULL,
  subject_type varchar(20) NOT NULL,
  subject_id varchar(64) NOT NULL,
  subject_name varchar(200),
  enabled boolean NOT NULL DEFAULT true,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  CONSTRAINT ck_app_role_binding_role CHECK (role IN ('admin', 'approver', 'member')),
  CONSTRAINT ck_app_role_binding_subject CHECK (subject_type IN ('user', 'department'))
);

ALTER TABLE app_role_binding ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON app_role_binding
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON app_role_binding
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON app_role_binding
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON app_role_binding
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE UNIQUE INDEX uk_app_role_binding ON app_role_binding (role, subject_type, subject_id);
CREATE INDEX idx_app_role_binding_subject ON app_role_binding (subject_type, subject_id) WHERE enabled;

COMMENT ON TABLE app_role_binding IS '应用内 RBAC 角色绑定，支持按用户或部门授权';

-- ------------------------------------------------------------
-- 3. 台账类别
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ledger_category (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(20) NOT NULL,
  name varchar(50) NOT NULL,
  prefix varchar(10) NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  )
);

ALTER TABLE ledger_category ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON ledger_category
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON ledger_category
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON ledger_category
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON ledger_category
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE UNIQUE INDEX uk_ledger_category_code ON ledger_category (code);
CREATE UNIQUE INDEX uk_ledger_category_prefix ON ledger_category (prefix);

COMMENT ON TABLE ledger_category IS '台账类别：费用/资产/合同/采购/会议活动等';
COMMENT ON COLUMN ledger_category.prefix IS '台账编号前缀，例如 EXP/AST/CTR/PUR/MTG';

-- ------------------------------------------------------------
-- 4. 审批人配置（按类别；category_id 为空表示全局默认）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS approval_assignment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES ledger_category(id) ON DELETE CASCADE,
  approver_open_id varchar(64) NOT NULL,
  approver_name varchar(100) NOT NULL,
  priority integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  )
);

ALTER TABLE approval_assignment ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON approval_assignment
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON approval_assignment
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON approval_assignment
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON approval_assignment
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE UNIQUE INDEX uk_approval_assignment_category
  ON approval_assignment (category_id, approver_open_id)
  WHERE category_id IS NOT NULL;
CREATE UNIQUE INDEX uk_approval_assignment_default
  ON approval_assignment (approver_open_id)
  WHERE category_id IS NULL AND enabled;
CREATE INDEX idx_approval_assignment_category ON approval_assignment (category_id, priority);

COMMENT ON TABLE approval_assignment IS '台账审批人配置；category_id 为空表示全局默认审批人';

-- ------------------------------------------------------------
-- 5. 台账主表
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_no varchar(40) NOT NULL,
  category_id uuid NOT NULL REFERENCES ledger_category(id),
  occurred_date date NOT NULL,
  amount numeric(14, 2) NOT NULL DEFAULT 0,
  handler_id varchar(64) NOT NULL,
  handler_name varchar(100) NOT NULL,
  department_id varchar(64),
  department_name varchar(200),
  project varchar(200),
  counterparty varchar(200),
  remark text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(20) NOT NULL DEFAULT 'draft',
  current_approver_id varchar(64),
  current_approver_name varchar(100),
  submitted_at TIMESTAMP(3) WITH TIME ZONE,
  approved_at TIMESTAMP(3) WITH TIME ZONE,
  rejected_at TIMESTAMP(3) WITH TIME ZONE,
  voided_at TIMESTAMP(3) WITH TIME ZONE,
  version integer NOT NULL DEFAULT 1,
  deleted_at TIMESTAMP(3) WITH TIME ZONE,
  deleted_by user_profile,
  delete_reason varchar(200),
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  CONSTRAINT ck_ledger_status CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'voided')),
  CONSTRAINT ck_ledger_amount CHECK (amount >= 0),
  CONSTRAINT ck_ledger_occurred_date CHECK (occurred_date <= CURRENT_DATE)
);

ALTER TABLE ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON ledger
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON ledger
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON ledger
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON ledger
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE UNIQUE INDEX uk_ledger_ledger_no ON ledger (ledger_no);
CREATE INDEX idx_ledger_category ON ledger (category_id);
CREATE INDEX idx_ledger_status_date ON ledger (status, occurred_date DESC);
CREATE INDEX idx_ledger_handler ON ledger (handler_id);
CREATE INDEX idx_ledger_department ON ledger (department_id);
CREATE INDEX idx_ledger_created_by ON ledger (((_created_by).user_id));
CREATE INDEX idx_ledger_approver_pending
  ON ledger (current_approver_id)
  WHERE status = 'pending' AND deleted_at IS NULL;
CREATE INDEX idx_ledger_active_date
  ON ledger (occurred_date DESC)
  WHERE deleted_at IS NULL;

COMMENT ON TABLE ledger IS '台账主表，软删除；金额单位为元';
COMMENT ON COLUMN ledger.ledger_no IS '台账编号，全局唯一；空值时按类别前缀自动生成';
COMMENT ON COLUMN ledger.amount IS '发生金额，numeric(14,2)，必须 >= 0';
COMMENT ON COLUMN ledger.handler_id IS '经办人飞书 open_id，必须存在于 app_user';
COMMENT ON COLUMN ledger.extra IS '@type Record<string, unknown>';
COMMENT ON COLUMN ledger.version IS '乐观锁版本号，每次写操作 +1';

-- ------------------------------------------------------------
-- 6. 台账附件
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ledger_attachment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid REFERENCES ledger(id) ON DELETE CASCADE,
  file_name varchar(255) NOT NULL,
  file_url text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  mime_type varchar(100),
  uploaded_by user_profile,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  )
);

ALTER TABLE ledger_attachment ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON ledger_attachment
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON ledger_attachment
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON ledger_attachment
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON ledger_attachment
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE INDEX idx_ledger_attachment_ledger ON ledger_attachment (ledger_id);

COMMENT ON TABLE ledger_attachment IS '台账附件，文件保存在妙搭应用文件存储；上传时 ledger_id 可为空，保存台账后绑定';
COMMENT ON COLUMN ledger_attachment.file_url IS '应用文件存储返回的文件地址或受签名保护的 object key';

-- ------------------------------------------------------------
-- 7. 审批记录（不可变，只追加）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS approval_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL REFERENCES ledger(id) ON DELETE CASCADE,
  action varchar(20) NOT NULL,
  from_status varchar(20),
  to_status varchar(20),
  operator_id varchar(64) NOT NULL,
  operator_name varchar(100) NOT NULL,
  comment_text text,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  CONSTRAINT ck_approval_record_action CHECK (action IN ('submit', 'approve', 'reject', 'void'))
);

ALTER TABLE approval_record ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON approval_record
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON approval_record
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON approval_record
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON approval_record
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE INDEX idx_approval_record_ledger ON approval_record (ledger_id, _created_at ASC);
CREATE INDEX idx_approval_record_operator ON approval_record (operator_id, _created_at DESC);

COMMENT ON TABLE approval_record IS '审批流水：提交/批准/驳回/作废，只追加不修改';

-- ------------------------------------------------------------
-- 8. 变更历史（保留完整快照，接口默认返回最近 20 条）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ledger_change (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL REFERENCES ledger(id) ON DELETE CASCADE,
  action varchar(20) NOT NULL,
  before_data jsonb,
  after_data jsonb,
  operator_id varchar(64) NOT NULL,
  operator_name varchar(100) NOT NULL,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  CONSTRAINT ck_ledger_change_action CHECK (action IN ('create', 'update', 'submit', 'approve', 'reject', 'void', 'delete'))
);

ALTER TABLE ledger_change ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON ledger_change
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON ledger_change
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON ledger_change
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON ledger_change
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE INDEX idx_ledger_change_ledger ON ledger_change (ledger_id, _created_at DESC);

COMMENT ON TABLE ledger_change IS '台账变更历史，记录变更前后快照；详情页展示最近 20 条';
COMMENT ON COLUMN ledger_change.before_data IS '@type Record<string, unknown>';
COMMENT ON COLUMN ledger_change.after_data IS '@type Record<string, unknown>';

-- ------------------------------------------------------------
-- 9. 字段权限矩阵
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS field_permission (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role varchar(20) NOT NULL,
  field_key varchar(50) NOT NULL,
  can_view boolean NOT NULL DEFAULT true,
  can_edit boolean NOT NULL DEFAULT false,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  CONSTRAINT ck_field_permission_role CHECK (role IN ('admin', 'approver', 'member'))
);

ALTER TABLE field_permission ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON field_permission
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON field_permission
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON field_permission
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON field_permission
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE UNIQUE INDEX uk_field_permission ON field_permission (role, field_key);

COMMENT ON TABLE field_permission IS '按角色的字段可见/可编辑权限，由管理员在管理页配置';

-- ------------------------------------------------------------
-- 10. 通知日志
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid REFERENCES ledger(id) ON DELETE SET NULL,
  recipient_id varchar(64) NOT NULL,
  template varchar(40) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'pending',
  error_message text,
  sent_at TIMESTAMP(3) WITH TIME ZONE,
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  CONSTRAINT ck_notification_log_status CHECK (status IN ('pending', 'sent', 'failed'))
);

ALTER TABLE notification_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON notification_log
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON notification_log
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON notification_log
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON notification_log
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

CREATE INDEX idx_notification_log_ledger ON notification_log (ledger_id, _created_at DESC);
CREATE INDEX idx_notification_log_recipient ON notification_log (recipient_id, _created_at DESC);

COMMENT ON TABLE notification_log IS '飞书消息通知日志，发送失败不回滚审批事务';

-- ------------------------------------------------------------
-- 11. 系统配置
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS system_config (
  config_key varchar(100) PRIMARY KEY,
  config_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  description varchar(200),
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  )
);

ALTER TABLE system_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON system_config
  TO service_role USING (true);
CREATE POLICY "查看全部数据" ON system_config
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改全部数据" ON system_config
  AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "修改本人数据" ON system_config
  AS PERMISSIVE FOR ALL TO authenticated USING (
    current_setting('app.user_id', TRUE) = ((_created_by).user_id)::text
  );

COMMENT ON TABLE system_config IS '系统级配置：导出上限、审批模式、通讯录同步范围等';
COMMENT ON COLUMN system_config.config_value IS '@type Record<string, unknown>';

-- ------------------------------------------------------------
-- 12. 初始化数据：5 类台账
-- ------------------------------------------------------------
INSERT INTO ledger_category (code, name, prefix, sort_order)
VALUES
  ('expense',  '费用台账',     'EXP', 10),
  ('asset',    '资产台账',     'AST', 20),
  ('contract', '合同台账',     'CTR', 30),
  ('purchase', '采购台账',     'PUR', 40),
  ('meeting',  '会议活动台账', 'MTG', 50)
ON CONFLICT (code) DO NOTHING;

-- 默认字段权限：管理员全量可编辑；成员可编辑草稿业务字段；审批人只读
INSERT INTO field_permission (role, field_key, can_view, can_edit)
SELECT
  r.role,
  f.field_key,
  TRUE,
  CASE
    WHEN r.role = 'admin' THEN TRUE
    WHEN r.role = 'member' AND f.field_key IN (
      'category', 'occurred_date', 'amount', 'handler', 'department',
      'project', 'counterparty', 'remark', 'attachments'
    ) THEN TRUE
    ELSE FALSE
  END
FROM (VALUES ('admin'), ('approver'), ('member')) AS r(role)
CROSS JOIN (VALUES
  ('ledger_no'), ('category'), ('occurred_date'), ('amount'), ('handler'),
  ('department'), ('project'), ('counterparty'), ('remark'), ('attachments'),
  ('status'), ('approval'), ('audit')
) AS f(field_key)
ON CONFLICT (role, field_key) DO NOTHING;

-- 默认系统配置
INSERT INTO system_config (config_key, config_value, description)
VALUES
  ('export_max_rows', '{"value": 20000}'::jsonb, '单次导出最大行数'),
  ('approval_mode', '{"value": "single"}'::jsonb, '审批模式：single 单级审批'),
  ('contact_sync_scope', '{"department_ids": []}'::jsonb, '通讯录同步范围，空数组表示根部门')
ON CONFLICT (config_key) DO NOTHING;

COMMIT;
