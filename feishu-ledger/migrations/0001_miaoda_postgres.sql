-- ============================================================================
-- 飞书台账通（Feishu Ledger）— 妙搭 (Miaoda/Spark) PostgreSQL 平台规范 DDL
-- 遵循规范：
-- 1. 裸表名（不带 public. 前缀）、单数 snake_case 命名
-- 2. 必须包含 4 个审计列 (_created_at, _created_by, _updated_at, _updated_by)
-- 3. 人员关联使用平台复合类型 user_profile
-- 4. JSONB 字段附带 COMMENT ON COLUMN '@type {...}' 声明
-- 5. 开启 ROW LEVEL SECURITY 及 4 条标准策略
-- ============================================================================

BEGIN;

-- 1. 台账类别与字段配置表 (ledger_category)
CREATE TABLE IF NOT EXISTS ledger_category (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(64) NOT NULL,
  name varchar(100) NOT NULL,
  description varchar(255) NOT NULL DEFAULT '',
  approver_open_id varchar(128) NOT NULL DEFAULT '',
  approver_name varchar(100) NOT NULL DEFAULT '',
  field_permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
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

COMMENT ON COLUMN ledger_category.field_permissions IS '@type { requiredFields?: string[]; hiddenFields?: string[]; readonlyForMember?: string[] }';
CREATE UNIQUE INDEX IF NOT EXISTS uk_ledger_category_code ON ledger_category(code);

ALTER TABLE ledger_category ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_role_bypass_policy ON ledger_category TO service_role USING (true);
CREATE POLICY "修改全部数据" ON ledger_category AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "查看全部数据" ON ledger_category AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改本人数据" ON ledger_category AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

-- 2. 飞书成员与角色授权表 (feishu_member)
CREATE TABLE IF NOT EXISTS feishu_member (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  open_id varchar(128) NOT NULL,
  name varchar(100) NOT NULL,
  en_name varchar(100) NOT NULL DEFAULT '',
  department_id varchar(128) NOT NULL DEFAULT '',
  department_name varchar(128) NOT NULL DEFAULT '',
  role varchar(64) NOT NULL DEFAULT 'member', -- admin | approver | member | unauthorized
  avatar_url text NOT NULL DEFAULT '',
  email varchar(128) NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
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

CREATE UNIQUE INDEX IF NOT EXISTS uk_feishu_member_open_id ON feishu_member(open_id);

ALTER TABLE feishu_member ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_role_bypass_policy ON feishu_member TO service_role USING (true);
CREATE POLICY "修改全部数据" ON feishu_member AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "查看全部数据" ON feishu_member AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改本人数据" ON feishu_member AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

-- 3. 台账主表 (ledger_record)
CREATE TABLE IF NOT EXISTS ledger_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_no varchar(64) NOT NULL,
  category_code varchar(64) NOT NULL,
  category_name varchar(100) NOT NULL,
  occur_date varchar(20) NOT NULL,
  amount numeric(18, 2) NOT NULL DEFAULT 0,
  handler_profile user_profile,
  handler_open_id varchar(128) NOT NULL,
  handler_name varchar(100) NOT NULL,
  department varchar(128) NOT NULL,
  project_name varchar(200) NOT NULL DEFAULT '',
  counterparty varchar(200) NOT NULL DEFAULT '',
  remark text NOT NULL DEFAULT '',
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  status varchar(64) NOT NULL DEFAULT 'draft', -- draft | pending_approval | approved | rejected | voided
  current_approver_open_id varchar(128) NOT NULL DEFAULT '',
  current_approver_name varchar(100) NOT NULL DEFAULT '',
  creator_open_id varchar(128) NOT NULL,
  creator_name varchar(100) NOT NULL,
  updater_open_id varchar(128) NOT NULL,
  updater_name varchar(100) NOT NULL,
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

COMMENT ON COLUMN ledger_record.attachments IS '@type Array<{ name: string; url: string; size: number; mimeType: string; uploadedAt: string }>';
CREATE UNIQUE INDEX IF NOT EXISTS uk_ledger_record_no ON ledger_record(ledger_no);
CREATE INDEX IF NOT EXISTS idx_ledger_record_category ON ledger_record(category_code);
CREATE INDEX IF NOT EXISTS idx_ledger_record_status ON ledger_record(status);
CREATE INDEX IF NOT EXISTS idx_ledger_record_occur_date ON ledger_record(occur_date);
CREATE INDEX IF NOT EXISTS idx_ledger_record_handler ON ledger_record(handler_open_id);

ALTER TABLE ledger_record ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_role_bypass_policy ON ledger_record TO service_role USING (true);
CREATE POLICY "修改全部数据" ON ledger_record AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "查看全部数据" ON ledger_record AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改本人数据" ON ledger_record AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

-- 4. 审批记录表 (ledger_approval_log)
CREATE TABLE IF NOT EXISTS ledger_approval_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL,
  ledger_no varchar(64) NOT NULL,
  action varchar(64) NOT NULL, -- submit | approve | reject | void
  from_status varchar(64) NOT NULL,
  to_status varchar(64) NOT NULL,
  operator_open_id varchar(128) NOT NULL,
  operator_name varchar(100) NOT NULL,
  comment text NOT NULL DEFAULT '',
  notify_status varchar(64) NOT NULL DEFAULT 'pending',
  notify_message_id varchar(128) NOT NULL DEFAULT '',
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

CREATE INDEX IF NOT EXISTS idx_ledger_approval_ledger_id ON ledger_approval_log(ledger_id);

ALTER TABLE ledger_approval_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_role_bypass_policy ON ledger_approval_log TO service_role USING (true);
CREATE POLICY "修改全部数据" ON ledger_approval_log AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "查看全部数据" ON ledger_approval_log AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改本人数据" ON ledger_approval_log AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

-- 5. 台账变更历史表 (ledger_change_history) — 每条台账至少保留最近 20 次变更
CREATE TABLE IF NOT EXISTS ledger_change_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL,
  ledger_no varchar(64) NOT NULL,
  change_type varchar(64) NOT NULL, -- create | update | submit | approve | reject | void | delete
  changed_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  snapshot_after jsonb NOT NULL DEFAULT '{}'::jsonb,
  operator_open_id varchar(128) NOT NULL,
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
  )
);

COMMENT ON COLUMN ledger_change_history.changed_fields IS '@type Array<{ field: string; label: string; before: unknown; after: unknown }>';
COMMENT ON COLUMN ledger_change_history.snapshot_after IS '@type Record<string, unknown>';
CREATE INDEX IF NOT EXISTS idx_ledger_history_ledger_id ON ledger_change_history(ledger_id, _created_at DESC);

ALTER TABLE ledger_change_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_role_bypass_policy ON ledger_change_history TO service_role USING (true);
CREATE POLICY "修改全部数据" ON ledger_change_history AS PERMISSIVE FOR ALL TO authenticated USING (true);
CREATE POLICY "查看全部数据" ON ledger_change_history AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);
CREATE POLICY "修改本人数据" ON ledger_change_history AS PERMISSIVE FOR ALL TO authenticated USING (
  (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
  AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
);

COMMIT;
