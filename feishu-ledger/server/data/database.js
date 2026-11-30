/**
 * 数据层（Data Layer）— SQLite 持久化数据库初始化与预置数据
 * 使用 Node 24 内置 node:sqlite 模块实现零外部二进制依赖的本地持久化存储
 * 字段与语义对齐 migrations/0001_miaoda_postgres.sql (妙搭 PostgreSQL 规范)
 */
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const DATA_DIR = process.env.LEDGER_DATA_DIR || path.join(__dirname, '../../data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.LEDGER_DB_PATH || path.join(DATA_DIR, 'feishu_ledger.sqlite');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ledger_category (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      approver_open_id TEXT NOT NULL DEFAULT '',
      approver_name TEXT NOT NULL DEFAULT '',
      field_permissions TEXT NOT NULL DEFAULT '{}',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      _created_at TEXT NOT NULL,
      _created_by TEXT NOT NULL,
      _updated_at TEXT NOT NULL,
      _updated_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feishu_member (
      id TEXT PRIMARY KEY,
      open_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      en_name TEXT NOT NULL DEFAULT '',
      department_id TEXT NOT NULL DEFAULT '',
      department_name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'member',
      avatar_url TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      _created_at TEXT NOT NULL,
      _created_by TEXT NOT NULL,
      _updated_at TEXT NOT NULL,
      _updated_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ledger_record (
      id TEXT PRIMARY KEY,
      ledger_no TEXT NOT NULL UNIQUE,
      category_code TEXT NOT NULL,
      category_name TEXT NOT NULL,
      occur_date TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      handler_open_id TEXT NOT NULL,
      handler_name TEXT NOT NULL,
      department TEXT NOT NULL,
      project_name TEXT NOT NULL DEFAULT '',
      counterparty TEXT NOT NULL DEFAULT '',
      remark TEXT NOT NULL DEFAULT '',
      attachments TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'draft',
      current_approver_open_id TEXT NOT NULL DEFAULT '',
      current_approver_name TEXT NOT NULL DEFAULT '',
      creator_open_id TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      updater_open_id TEXT NOT NULL,
      updater_name TEXT NOT NULL,
      _created_at TEXT NOT NULL,
      _created_by TEXT NOT NULL,
      _updated_at TEXT NOT NULL,
      _updated_by TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ledger_record_category ON ledger_record(category_code);
    CREATE INDEX IF NOT EXISTS idx_ledger_record_status ON ledger_record(status);
    CREATE INDEX IF NOT EXISTS idx_ledger_record_occur_date ON ledger_record(occur_date);
    CREATE INDEX IF NOT EXISTS idx_ledger_record_handler ON ledger_record(handler_open_id);

    CREATE TABLE IF NOT EXISTS ledger_approval_log (
      id TEXT PRIMARY KEY,
      ledger_id TEXT NOT NULL,
      ledger_no TEXT NOT NULL,
      action TEXT NOT NULL,
      from_status TEXT NOT NULL,
      to_status TEXT NOT NULL,
      operator_open_id TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      notify_status TEXT NOT NULL DEFAULT 'pending',
      notify_message_id TEXT NOT NULL DEFAULT '',
      _created_at TEXT NOT NULL,
      _created_by TEXT NOT NULL,
      _updated_at TEXT NOT NULL,
      _updated_by TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ledger_approval_ledger_id ON ledger_approval_log(ledger_id);

    CREATE TABLE IF NOT EXISTS ledger_change_history (
      id TEXT PRIMARY KEY,
      ledger_id TEXT NOT NULL,
      ledger_no TEXT NOT NULL,
      change_type TEXT NOT NULL,
      changed_fields TEXT NOT NULL DEFAULT '[]',
      snapshot_after TEXT NOT NULL DEFAULT '{}',
      operator_open_id TEXT NOT NULL,
      operator_name TEXT NOT NULL,
      _created_at TEXT NOT NULL,
      _created_by TEXT NOT NULL,
      _updated_at TEXT NOT NULL,
      _updated_by TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ledger_history_ledger_id ON ledger_change_history(ledger_id, _created_at DESC);
  `);
}

function nowISO() {
  return new Date().toISOString();
}

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function monthDayStr(dayNum) {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const safeDay = Math.min(dayNum, d.getDate());
  const day = String(Math.max(1, safeDay)).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function seedIfEmpty(realFeishuUser) {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM feishu_member').get();
  if (countRow.cnt > 0) return;

  const ts = nowISO();
  const adminOpenId = (realFeishuUser && realFeishuUser.openId) || 'ou_fd2605e1f9eb14a3074620933549c9e0';
  const adminName = (realFeishuUser && realFeishuUser.name) || '夏油杰 (Geto Suguru)';
  const adminAvatar = (realFeishuUser && realFeishuUser.avatarUrl) || '';

  const members = [
    {
      id: crypto.randomUUID(),
      open_id: adminOpenId,
      name: adminName,
      en_name: 'Geto Suguru',
      department_id: 'od-finance-hq',
      department_name: '企业数字化与财务管理部',
      role: 'admin',
      avatar_url: adminAvatar,
      email: 'admin@company.feishu.cn',
    },
    {
      id: crypto.randomUUID(),
      open_id: 'ou_approver_zhangwei_001',
      name: '张伟（财务总监）',
      en_name: 'Wei Zhang',
      department_id: 'od-finance-01',
      department_name: '财务部',
      role: 'approver',
      avatar_url: '',
      email: 'zhangwei@company.feishu.cn',
    },
    {
      id: crypto.randomUUID(),
      open_id: 'ou_approver_lina_002',
      name: '李娜（行政采购负责人）',
      en_name: 'Na Li',
      department_id: 'od-admin-02',
      department_name: '行政与采购部',
      role: 'approver',
      avatar_url: '',
      email: 'lina@company.feishu.cn',
    },
    {
      id: crypto.randomUUID(),
      open_id: 'ou_member_wangfang_003',
      name: '王芳',
      en_name: 'Fang Wang',
      department_id: 'od-rd-03',
      department_name: '研发中心',
      role: 'member',
      avatar_url: '',
      email: 'wangfang@company.feishu.cn',
    },
    {
      id: crypto.randomUUID(),
      open_id: 'ou_member_chenming_004',
      name: '陈明',
      en_name: 'Ming Chen',
      department_id: 'od-mkt-04',
      department_name: '市场运营部',
      role: 'member',
      avatar_url: '',
      email: 'chenming@company.feishu.cn',
    },
    {
      id: crypto.randomUUID(),
      open_id: 'ou_guest_unauth_999',
      name: '外部访客（未授权）',
      en_name: 'External Guest',
      department_id: 'od-ext-99',
      department_name: '外部协作组',
      role: 'unauthorized',
      avatar_url: '',
      email: 'guest@external.com',
    },
  ];

  const insertMember = db.prepare(`
    INSERT INTO feishu_member (
      id, open_id, name, en_name, department_id, department_name, role, avatar_url, email, is_active,
      _created_at, _created_by, _updated_at, _updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `);

  for (const m of members) {
    insertMember.run(
      m.id, m.open_id, m.name, m.en_name, m.department_id, m.department_name, m.role, m.avatar_url, m.email,
      ts, adminOpenId, ts, adminOpenId
    );
  }

  // 预置 5 类常见台账：费用台账、资产台账、合同台账、采购台账、会议活动台账
  const categories = [
    {
      code: 'EXPENSE',
      name: '费用台账',
      description: '日常差旅、招待、办公费用报销及成本归集台账',
      approver_open_id: 'ou_approver_zhangwei_001',
      approver_name: '张伟（财务总监）',
      field_permissions: {
        requiredFields: ['project_name'],
        hiddenFields: [],
        readonlyForMember: [],
      },
      sort_order: 1,
    },
    {
      code: 'ASSET',
      name: '资产台账',
      description: 'IT设备、办公家具、无形资产购置及领用登记台账',
      approver_open_id: 'ou_approver_lina_002',
      approver_name: '李娜（行政采购负责人）',
      field_permissions: {
        requiredFields: ['counterparty'],
        hiddenFields: [],
        readonlyForMember: [],
      },
      sort_order: 2,
    },
    {
      code: 'CONTRACT',
      name: '合同台账',
      description: '商务销售合同、技术服务协议、框架合同履约收支台账',
      approver_open_id: 'ou_approver_zhangwei_001',
      approver_name: '张伟（财务总监）',
      field_permissions: {
        requiredFields: ['project_name', 'counterparty'],
        hiddenFields: [],
        readonlyForMember: [],
      },
      sort_order: 3,
    },
    {
      code: 'PROCUREMENT',
      name: '采购台账',
      description: '云资源采购、软硬件集中采购、供应商付款结算台账',
      approver_open_id: 'ou_approver_lina_002',
      approver_name: '李娜（行政采购负责人）',
      field_permissions: {
        requiredFields: ['counterparty'],
        hiddenFields: [],
        readonlyForMember: [],
      },
      sort_order: 4,
    },
    {
      code: 'MEETING_EVENT',
      name: '会议活动台账',
      description: '年度发布会、客户沙龙、团建培训及大型内外部活动支出台账',
      approver_open_id: adminOpenId,
      approver_name: adminName,
      field_permissions: {
        requiredFields: ['project_name'],
        hiddenFields: [],
        readonlyForMember: [],
      },
      sort_order: 5,
    },
  ];

  const insertCat = db.prepare(`
    INSERT INTO ledger_category (
      id, code, name, description, approver_open_id, approver_name, field_permissions, is_active, sort_order,
      _created_at, _created_by, _updated_at, _updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
  `);

  for (const c of categories) {
    insertCat.run(
      crypto.randomUUID(), c.code, c.name, c.description, c.approver_open_id, c.approver_name,
      JSON.stringify(c.field_permissions), c.sort_order, ts, adminOpenId, ts, adminOpenId
    );
  }

  const today = todayStr();
  const sampleRecords = [
    {
      ledger_no: 'TZ-202611-0001',
      category_code: 'EXPENSE',
      category_name: '费用台账',
      occur_date: today,
      amount: 12850.00,
      handler_open_id: 'ou_member_wangfang_003',
      handler_name: '王芳',
      department: '研发中心',
      project_name: '飞书工作台二期升级',
      counterparty: '北京商旅出行服务有限公司',
      remark: '研发团队赴上海客户现场驻场差旅与住宿费结算',
      status: 'pending_approval',
      current_approver_open_id: 'ou_approver_zhangwei_001',
      current_approver_name: '张伟（财务总监）',
      creator_open_id: 'ou_member_wangfang_003',
      creator_name: '王芳',
      created_today: true,
    },
    {
      ledger_no: 'TZ-202611-0002',
      category_code: 'ASSET',
      category_name: '资产台账',
      occur_date: monthDayStr(5),
      amount: 68900.00,
      handler_open_id: adminOpenId,
      handler_name: adminName,
      department: '企业数字化与财务管理部',
      project_name: '2026Q4 研发终端设备更新',
      counterparty: '京东企业购自营供应商',
      remark: '新入职工程师 MacBook Pro 16寸 4台固定资产入库',
      status: 'approved',
      current_approver_open_id: 'ou_approver_lina_002',
      current_approver_name: '李娜（行政采购负责人）',
      creator_open_id: adminOpenId,
      creator_name: adminName,
      created_today: false,
    },
    {
      ledger_no: 'TZ-202611-0003',
      category_code: 'CONTRACT',
      category_name: '合同台账',
      occur_date: monthDayStr(10),
      amount: 240000.00,
      handler_open_id: adminOpenId,
      handler_name: adminName,
      department: '企业数字化与财务管理部',
      project_name: '集团数据中台年度维保协议',
      counterparty: '火山引擎科技有限公司',
      remark: '年度企业级云原生底座与安全保障服务首付款',
      status: 'approved',
      current_approver_open_id: 'ou_approver_zhangwei_001',
      current_approver_name: '张伟（财务总监）',
      creator_open_id: adminOpenId,
      creator_name: adminName,
      created_today: false,
    },
    {
      ledger_no: 'TZ-202611-0004',
      category_code: 'PROCUREMENT',
      category_name: '采购台账',
      occur_date: today,
      amount: 45600.50,
      handler_open_id: 'ou_member_chenming_004',
      handler_name: '陈明',
      department: '市场运营部',
      project_name: '双十一品牌联合推广物料采购',
      counterparty: '深圳创意视觉印务有限公司',
      remark: '线下展台搭建背板、周边礼盒定制批次一',
      status: 'pending_approval',
      current_approver_open_id: 'ou_approver_lina_002',
      current_approver_name: '李娜（行政采购负责人）',
      creator_open_id: 'ou_member_chenming_004',
      creator_name: '陈明',
      created_today: true,
    },
    {
      ledger_no: 'TZ-202611-0005',
      category_code: 'MEETING_EVENT',
      category_name: '会议活动台账',
      occur_date: today,
      amount: 32000.00,
      handler_open_id: 'ou_member_wangfang_003',
      handler_name: '王芳',
      department: '研发中心',
      project_name: '2026秋季技术架构委员会闭门峰会',
      counterparty: '杭州西湖国宾会议中心',
      remark: '主会场租赁、同传设备及茶歇服务预算台账（草稿待补充发票附件）',
      status: 'draft',
      current_approver_open_id: adminOpenId,
      current_approver_name: adminName,
      creator_open_id: 'ou_member_wangfang_003',
      creator_name: '王芳',
      created_today: true,
    },
    {
      ledger_no: 'TZ-202611-0006',
      category_code: 'EXPENSE',
      category_name: '费用台账',
      occur_date: monthDayStr(12),
      amount: 5800.00,
      handler_open_id: 'ou_member_chenming_004',
      handler_name: '陈明',
      department: '市场运营部',
      project_name: '渠道合作伙伴答谢晚宴',
      counterparty: '上海新荣记餐饮管理有限公司',
      remark: '缺少事前招待审批单号，已被财务驳回待补充说明',
      status: 'rejected',
      current_approver_open_id: 'ou_approver_zhangwei_001',
      current_approver_name: '张伟（财务总监）',
      creator_open_id: 'ou_member_chenming_004',
      creator_name: '陈明',
      created_today: false,
    },
    {
      ledger_no: 'TZ-202611-0007',
      category_code: 'PROCUREMENT',
      category_name: '采购台账',
      occur_date: monthDayStr(3),
      amount: 9900.00,
      handler_open_id: adminOpenId,
      handler_name: adminName,
      department: '企业数字化与财务管理部',
      project_name: '旧版测试服务器续费（已取消）',
      counterparty: '某云服务代理商',
      remark: '因业务迁移至容器集群，原采购计划作废归档',
      status: 'voided',
      current_approver_open_id: 'ou_approver_lina_002',
      current_approver_name: '李娜（行政采购负责人）',
      creator_open_id: adminOpenId,
      creator_name: adminName,
      created_today: false,
    },
  ];

  const insertRecord = db.prepare(`
    INSERT INTO ledger_record (
      id, ledger_no, category_code, category_name, occur_date, amount,
      handler_open_id, handler_name, department, project_name, counterparty, remark,
      attachments, status, current_approver_open_id, current_approver_name,
      creator_open_id, creator_name, updater_open_id, updater_name,
      _created_at, _created_by, _updated_at, _updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
    INSERT INTO ledger_change_history (
      id, ledger_id, ledger_no, change_type, changed_fields, snapshot_after,
      operator_open_id, operator_name, _created_at, _created_by, _updated_at, _updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertApproval = db.prepare(`
    INSERT INTO ledger_approval_log (
      id, ledger_id, ledger_no, action, from_status, to_status,
      operator_open_id, operator_name, comment, notify_status, notify_message_id,
      _created_at, _created_by, _updated_at, _updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const r of sampleRecords) {
    const id = crypto.randomUUID();
    const recTime = r.created_today
      ? nowISO()
      : new Date(Date.now() - 5 * 86400 * 1000).toISOString();

    insertRecord.run(
      id, r.ledger_no, r.category_code, r.category_name, r.occur_date, r.amount,
      r.handler_open_id, r.handler_name, r.department, r.project_name, r.counterparty, r.remark,
      JSON.stringify([]), r.status, r.current_approver_open_id, r.current_approver_name,
      r.creator_open_id, r.creator_name, r.creator_open_id, r.creator_name,
      recTime, r.creator_open_id, recTime, r.creator_open_id
    );

    insertHistory.run(
      crypto.randomUUID(),
      id,
      r.ledger_no,
      'create',
      JSON.stringify([
        { field: 'ledger_no', label: '台账编号', before: null, after: r.ledger_no },
        { field: 'amount', label: '金额', before: null, after: r.amount },
        { field: 'status', label: '状态', before: null, after: r.status },
      ]),
      JSON.stringify({ ledger_no: r.ledger_no, amount: r.amount, status: r.status }),
      r.creator_open_id,
      r.creator_name,
      recTime,
      r.creator_open_id,
      recTime,
      r.creator_open_id
    );

    if (r.status === 'approved') {
      insertApproval.run(
        crypto.randomUUID(), id, r.ledger_no, 'submit', 'draft', 'pending_approval',
        r.creator_open_id, r.creator_name, '发起台账入账审批', 'skipped', '',
        recTime, r.creator_open_id, recTime, r.creator_open_id
      );
      insertApproval.run(
        crypto.randomUUID(), id, r.ledger_no, 'approve', 'pending_approval', 'approved',
        r.current_approver_open_id, r.current_approver_name, '单据齐全，金额核对无误，予以批准。', 'sent', 'om_seed_approved',
        recTime, r.current_approver_open_id, recTime, r.current_approver_open_id
      );
    } else if (r.status === 'rejected') {
      insertApproval.run(
        crypto.randomUUID(), id, r.ledger_no, 'submit', 'draft', 'pending_approval',
        r.creator_open_id, r.creator_name, '提交月度招待费用台账', 'skipped', '',
        recTime, r.creator_open_id, recTime, r.creator_open_id
      );
      insertApproval.run(
        crypto.randomUUID(), id, r.ledger_no, 'reject', 'pending_approval', 'rejected',
        r.current_approver_open_id, r.current_approver_name, '请补充事前招待申请单编号后再行提交。', 'sent', 'om_seed_rejected',
        recTime, r.current_approver_open_id, recTime, r.current_approver_open_id
      );
    } else if (r.status === 'pending_approval') {
      insertApproval.run(
        crypto.randomUUID(), id, r.ledger_no, 'submit', 'draft', 'pending_approval',
        r.creator_open_id, r.creator_name, '已完成核对，请领导审批', 'skipped', '',
        recTime, r.creator_open_id, recTime, r.creator_open_id
      );
    }
  }
}

initSchema();

module.exports = {
  db,
  DB_PATH,
  DATA_DIR,
  nowISO,
  todayStr,
  seedIfEmpty,
};
