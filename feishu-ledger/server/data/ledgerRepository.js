/**
 * 数据层（Data Layer）— 台账与基础配置仓储 (Repository)
 * 负责全部 SQL 读写、分页查询、变更历史截断（保留至少最近 20 条，默认保留最近 50 条）
 */
const crypto = require('node:crypto');
const { db, nowISO, todayStr } = require('./database');

function parseRecordRow(row) {
  if (!row) return null;
  return {
    ...row,
    amount: Number(row.amount || 0),
    attachments: safeJsonParse(row.attachments, []),
  };
}

function parseCategoryRow(row) {
  if (!row) return null;
  return {
    ...row,
    is_active: Boolean(row.is_active),
    field_permissions: safeJsonParse(row.field_permissions, {
      requiredFields: [],
      hiddenFields: [],
      readonlyForMember: [],
    }),
  };
}

function safeJsonParse(str, fallback) {
  try {
    return typeof str === 'string' ? JSON.parse(str) : str || fallback;
  } catch {
    return fallback;
  }
}

const LedgerRepository = {
  // ---- 成员与组织 ----
  findMemberByOpenId(openId) {
    return db.prepare('SELECT * FROM feishu_member WHERE open_id = ?').get(openId) || null;
  },

  listMembers({ activeOnly = true } = {}) {
    if (activeOnly) {
      return db.prepare('SELECT * FROM feishu_member WHERE is_active = 1 ORDER BY _created_at ASC').all();
    }
    return db.prepare('SELECT * FROM feishu_member ORDER BY _created_at ASC').all();
  },

  upsertMember(member, operatorOpenId) {
    const existing = this.findMemberByOpenId(member.open_id);
    const ts = nowISO();
    if (existing) {
      db.prepare(`
        UPDATE feishu_member
        SET name = ?, department_id = ?, department_name = ?, role = ?, avatar_url = ?, email = ?, is_active = ?,
            _updated_at = ?, _updated_by = ?
        WHERE open_id = ?
      `).run(
        member.name ?? existing.name,
        member.department_id ?? existing.department_id,
        member.department_name ?? existing.department_name,
        member.role ?? existing.role,
        member.avatar_url ?? existing.avatar_url,
        member.email ?? existing.email,
        member.is_active !== undefined ? (member.is_active ? 1 : 0) : existing.is_active,
        ts,
        operatorOpenId || member.open_id,
        member.open_id
      );
      return this.findMemberByOpenId(member.open_id);
    }

    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO feishu_member (
        id, open_id, name, en_name, department_id, department_name, role, avatar_url, email, is_active,
        _created_at, _created_by, _updated_at, _updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    `).run(
      id,
      member.open_id,
      member.name,
      member.en_name || '',
      member.department_id || 'od-default',
      member.department_name || '默认部门',
      member.role || 'member',
      member.avatar_url || '',
      member.email || '',
      ts,
      operatorOpenId || member.open_id,
      ts,
      operatorOpenId || member.open_id
    );
    return this.findMemberByOpenId(member.open_id);
  },

  // ---- 台账类别与字段配置 ----
  listCategories({ includeInactive = false } = {}) {
    const sql = includeInactive
      ? 'SELECT * FROM ledger_category ORDER BY sort_order ASC, _created_at ASC'
      : 'SELECT * FROM ledger_category WHERE is_active = 1 ORDER BY sort_order ASC, _created_at ASC';
    return db.prepare(sql).all().map(parseCategoryRow);
  },

  findCategoryByCode(code) {
    return parseCategoryRow(db.prepare('SELECT * FROM ledger_category WHERE code = ?').get(code));
  },

  findCategoryById(id) {
    return parseCategoryRow(db.prepare('SELECT * FROM ledger_category WHERE id = ?').get(id));
  },

  createCategory(data, operatorOpenId) {
    const id = crypto.randomUUID();
    const ts = nowISO();
    db.prepare(`
      INSERT INTO ledger_category (
        id, code, name, description, approver_open_id, approver_name, field_permissions, is_active, sort_order,
        _created_at, _created_by, _updated_at, _updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      data.code,
      data.name,
      data.description || '',
      data.approver_open_id || '',
      data.approver_name || '',
      JSON.stringify(data.field_permissions || { requiredFields: [], hiddenFields: [], readonlyForMember: [] }),
      data.is_active !== false ? 1 : 0,
      Number(data.sort_order || 10),
      ts,
      operatorOpenId,
      ts,
      operatorOpenId
    );
    return this.findCategoryById(id);
  },

  updateCategory(id, data, operatorOpenId) {
    const existing = this.findCategoryById(id);
    if (!existing) return null;
    const ts = nowISO();
    const nextName = data.name ?? existing.name;
    db.prepare(`
      UPDATE ledger_category
      SET name = ?, description = ?, approver_open_id = ?, approver_name = ?,
          field_permissions = ?, is_active = ?, sort_order = ?,
          _updated_at = ?, _updated_by = ?
      WHERE id = ?
    `).run(
      nextName,
      data.description ?? existing.description,
      data.approver_open_id ?? existing.approver_open_id,
      data.approver_name ?? existing.approver_name,
      JSON.stringify(data.field_permissions ?? existing.field_permissions),
      data.is_active !== undefined ? (data.is_active ? 1 : 0) : (existing.is_active ? 1 : 0),
      data.sort_order !== undefined ? Number(data.sort_order) : existing.sort_order,
      ts,
      operatorOpenId,
      id
    );

    if (nextName !== existing.name) {
      db.prepare('UPDATE ledger_record SET category_name = ? WHERE category_code = ?').run(nextName, existing.code);
    }
    return this.findCategoryById(id);
  },

  // ---- 台账记录 CRUD 与多维筛选 ----
  findRecordById(id) {
    return parseRecordRow(db.prepare('SELECT * FROM ledger_record WHERE id = ?').get(id));
  },

  findRecordByNo(ledgerNo) {
    return parseRecordRow(db.prepare('SELECT * FROM ledger_record WHERE ledger_no = ?').get(ledgerNo));
  },

  generateNextLedgerNo() {
    const d = new Date();
    const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
    const prefix = `TZ-${ym}-`;
    const rows = db.prepare('SELECT ledger_no FROM ledger_record WHERE ledger_no LIKE ?').all(`${prefix}%`);
    let maxSeq = 0;
    for (const r of rows) {
      const tail = r.ledger_no.slice(prefix.length);
      const n = parseInt(tail, 10);
      if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
    }
    return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
  },

  buildFilterWhere(filters = {}, visibilityScope = {}) {
    const clauses = [];
    const params = [];

    // 数据范围隔离：普通成员只能查看本人创建或本人经办的台账；审批人可查看待本人审批 + 全量待审 + 本人台账；管理员查看全量
    if (visibilityScope.mode === 'member') {
      clauses.push('(creator_open_id = ? OR handler_open_id = ?)');
      params.push(visibilityScope.openId, visibilityScope.openId);
    } else if (visibilityScope.mode === 'approver') {
      clauses.push(
        '(creator_open_id = ? OR handler_open_id = ? OR current_approver_open_id = ? OR status IN (\'pending_approval\', \'approved\', \'rejected\'))'
      );
      params.push(visibilityScope.openId, visibilityScope.openId, visibilityScope.openId);
    }

    if (filters.keyword && String(filters.keyword).trim()) {
      const kw = `%${String(filters.keyword).trim()}%`;
      clauses.push('(ledger_no LIKE ? OR project_name LIKE ? OR counterparty LIKE ? OR remark LIKE ? OR handler_name LIKE ?)');
      params.push(kw, kw, kw, kw, kw);
    }

    if (filters.ledger_no && String(filters.ledger_no).trim()) {
      clauses.push('ledger_no LIKE ?');
      params.push(`%${String(filters.ledger_no).trim()}%`);
    }

    if (filters.category_code && String(filters.category_code).trim()) {
      clauses.push('category_code = ?');
      params.push(String(filters.category_code).trim());
    }

    if (filters.status && String(filters.status).trim()) {
      clauses.push('status = ?');
      params.push(String(filters.status).trim());
    }

    if (filters.department && String(filters.department).trim()) {
      clauses.push('department LIKE ?');
      params.push(`%${String(filters.department).trim()}%`);
    }

    if (filters.handler && String(filters.handler).trim()) {
      const h = String(filters.handler).trim();
      clauses.push('(handler_open_id = ? OR handler_name LIKE ?)');
      params.push(h, `%${h}%`);
    }

    if (filters.date_from && String(filters.date_from).trim()) {
      clauses.push('occur_date >= ?');
      params.push(String(filters.date_from).trim());
    }

    if (filters.date_to && String(filters.date_to).trim()) {
      clauses.push('occur_date <= ?');
      params.push(String(filters.date_to).trim());
    }

    if (filters.amount_min !== undefined && filters.amount_min !== '' && filters.amount_min !== null) {
      const minVal = Number(filters.amount_min);
      if (!Number.isNaN(minVal)) {
        clauses.push('amount >= ?');
        params.push(minVal);
      }
    }

    if (filters.amount_max !== undefined && filters.amount_max !== '' && filters.amount_max !== null) {
      const maxVal = Number(filters.amount_max);
      if (!Number.isNaN(maxVal)) {
        clauses.push('amount <= ?');
        params.push(maxVal);
      }
    }

    if (filters.only_pending_for_approver) {
      clauses.push("status = 'pending_approval'");
      if (filters.approver_open_id) {
        clauses.push('(current_approver_open_id = ? OR current_approver_open_id = \'\')');
        params.push(filters.approver_open_id);
      }
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return { whereSql, params };
  },

  queryRecords({ filters = {}, visibilityScope = {}, page = 1, pageSize = 20, sortBy = '_created_at', sortOrder = 'desc' }) {
    const allowedSortCols = new Set(['_created_at', '_updated_at', 'occur_date', 'amount', 'ledger_no', 'status']);
    const col = allowedSortCols.has(sortBy) ? sortBy : '_created_at';
    const dir = String(sortOrder).toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safePageSize = Math.min(100, Math.max(1, parseInt(pageSize, 10) || 20));
    const offset = (safePage - 1) * safePageSize;

    const { whereSql, params } = this.buildFilterWhere(filters, visibilityScope);

    const countRow = db.prepare(`SELECT COUNT(*) as total, COALESCE(SUM(amount), 0) as sum_amount FROM ledger_record ${whereSql}`).get(...params);
    const items = db
      .prepare(`SELECT * FROM ledger_record ${whereSql} ORDER BY ${col} ${dir}, id DESC LIMIT ? OFFSET ?`)
      .all(...params, safePageSize, offset)
      .map(parseRecordRow);

    return {
      items,
      total: Number(countRow.total || 0),
      sum_amount: Number(countRow.sum_amount || 0),
      page: safePage,
      page_size: safePageSize,
      total_pages: Math.max(1, Math.ceil(Number(countRow.total || 0) / safePageSize)),
    };
  },

  queryAllMatchingRecords({ filters = {}, visibilityScope = {}, sortBy = 'occur_date', sortOrder = 'desc' }) {
    const allowedSortCols = new Set(['_created_at', '_updated_at', 'occur_date', 'amount', 'ledger_no', 'status']);
    const col = allowedSortCols.has(sortBy) ? sortBy : 'occur_date';
    const dir = String(sortOrder).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const { whereSql, params } = this.buildFilterWhere(filters, visibilityScope);
    return db
      .prepare(`SELECT * FROM ledger_record ${whereSql} ORDER BY ${col} ${dir} LIMIT 1000`)
      .all(...params)
      .map(parseRecordRow);
  },

  createRecord(record, operator) {
    const id = crypto.randomUUID();
    const ts = nowISO();
    db.prepare(`
      INSERT INTO ledger_record (
        id, ledger_no, category_code, category_name, occur_date, amount,
        handler_open_id, handler_name, department, project_name, counterparty, remark,
        attachments, status, current_approver_open_id, current_approver_name,
        creator_open_id, creator_name, updater_open_id, updater_name,
        _created_at, _created_by, _updated_at, _updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      record.ledger_no,
      record.category_code,
      record.category_name,
      record.occur_date,
      Number(record.amount),
      record.handler_open_id,
      record.handler_name,
      record.department,
      record.project_name || '',
      record.counterparty || '',
      record.remark || '',
      JSON.stringify(record.attachments || []),
      record.status || 'draft',
      record.current_approver_open_id || '',
      record.current_approver_name || '',
      operator.open_id,
      operator.name,
      operator.open_id,
      operator.name,
      ts,
      operator.open_id,
      ts,
      operator.open_id
    );
    return this.findRecordById(id);
  },

  updateRecord(id, updates, operator) {
    const existing = this.findRecordById(id);
    if (!existing) return null;
    const ts = nowISO();

    const next = {
      ledger_no: updates.ledger_no ?? existing.ledger_no,
      category_code: updates.category_code ?? existing.category_code,
      category_name: updates.category_name ?? existing.category_name,
      occur_date: updates.occur_date ?? existing.occur_date,
      amount: updates.amount !== undefined ? Number(updates.amount) : existing.amount,
      handler_open_id: updates.handler_open_id ?? existing.handler_open_id,
      handler_name: updates.handler_name ?? existing.handler_name,
      department: updates.department ?? existing.department,
      project_name: updates.project_name ?? existing.project_name,
      counterparty: updates.counterparty ?? existing.counterparty,
      remark: updates.remark ?? existing.remark,
      attachments: updates.attachments ?? existing.attachments,
      status: updates.status ?? existing.status,
      current_approver_open_id: updates.current_approver_open_id ?? existing.current_approver_open_id,
      current_approver_name: updates.current_approver_name ?? existing.current_approver_name,
    };

    db.prepare(`
      UPDATE ledger_record
      SET ledger_no = ?, category_code = ?, category_name = ?, occur_date = ?, amount = ?,
          handler_open_id = ?, handler_name = ?, department = ?, project_name = ?, counterparty = ?, remark = ?,
          attachments = ?, status = ?, current_approver_open_id = ?, current_approver_name = ?,
          updater_open_id = ?, updater_name = ?, _updated_at = ?, _updated_by = ?
      WHERE id = ?
    `).run(
      next.ledger_no,
      next.category_code,
      next.category_name,
      next.occur_date,
      next.amount,
      next.handler_open_id,
      next.handler_name,
      next.department,
      next.project_name,
      next.counterparty,
      next.remark,
      JSON.stringify(next.attachments),
      next.status,
      next.current_approver_open_id,
      next.current_approver_name,
      operator.open_id,
      operator.name,
      ts,
      operator.open_id,
      id
    );

    return this.findRecordById(id);
  },

  deleteRecordById(id) {
    db.prepare('DELETE FROM ledger_approval_log WHERE ledger_id = ?').run(id);
    db.prepare('DELETE FROM ledger_change_history WHERE ledger_id = ?').run(id);
    const res = db.prepare('DELETE FROM ledger_record WHERE id = ?').run(id);
    return res.changes > 0;
  },

  // ---- 审批记录与变更历史（保留最近 >= 20 次变更，上限 50 条防膨胀） ----
  appendApprovalLog(entry) {
    const id = crypto.randomUUID();
    const ts = nowISO();
    db.prepare(`
      INSERT INTO ledger_approval_log (
        id, ledger_id, ledger_no, action, from_status, to_status,
        operator_open_id, operator_name, comment, notify_status, notify_message_id,
        _created_at, _created_by, _updated_at, _updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      entry.ledger_id,
      entry.ledger_no,
      entry.action,
      entry.from_status,
      entry.to_status,
      entry.operator_open_id,
      entry.operator_name,
      entry.comment || '',
      entry.notify_status || 'pending',
      entry.notify_message_id || '',
      ts,
      entry.operator_open_id,
      ts,
      entry.operator_open_id
    );
    return id;
  },

  updateApprovalNotifyStatus(logId, notifyStatus, messageId = '') {
    db.prepare(`
      UPDATE ledger_approval_log
      SET notify_status = ?, notify_message_id = ?, _updated_at = ?
      WHERE id = ?
    `).run(notifyStatus, messageId, nowISO(), logId);
  },

  listApprovalLogs(ledgerId) {
    return db
      .prepare('SELECT * FROM ledger_approval_log WHERE ledger_id = ? ORDER BY _created_at DESC, rowid DESC')
      .all(ledgerId);
  },

  appendChangeHistory({ ledger_id, ledger_no, change_type, changed_fields, snapshot_after, operator }) {
    const id = crypto.randomUUID();
    const ts = nowISO();
    db.prepare(`
      INSERT INTO ledger_change_history (
        id, ledger_id, ledger_no, change_type, changed_fields, snapshot_after,
        operator_open_id, operator_name, _created_at, _created_by, _updated_at, _updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      ledger_id,
      ledger_no,
      change_type,
      JSON.stringify(changed_fields || []),
      JSON.stringify(snapshot_after || {}),
      operator.open_id,
      operator.name,
      ts,
      operator.open_id,
      ts,
      operator.open_id
    );

    // 保留最近 30 条（满足“至少记录最近 20 次变更”要求）
    const oldRows = db
      .prepare('SELECT id FROM ledger_change_history WHERE ledger_id = ? ORDER BY _created_at DESC, rowid DESC LIMIT -1 OFFSET 30')
      .all(ledger_id);
    if (oldRows.length > 0) {
      const delStmt = db.prepare('DELETE FROM ledger_change_history WHERE id = ?');
      for (const r of oldRows) delStmt.run(r.id);
    }
    return id;
  },

  listChangeHistory(ledgerId, limit = 25) {
    return db
      .prepare('SELECT * FROM ledger_change_history WHERE ledger_id = ? ORDER BY _created_at DESC, rowid DESC LIMIT ?')
      .all(ledgerId, limit)
      .map((r) => ({
        ...r,
        changed_fields: safeJsonParse(r.changed_fields, []),
        snapshot_after: safeJsonParse(r.snapshot_after, {}),
      }));
  },

  // ---- 数据看板聚合统计 ----
  getDashboardStats(visibilityScope = {}) {
    const today = todayStr();
    const ymPrefix = today.slice(0, 7); // YYYY-MM
    const { whereSql, params } = this.buildFilterWhere({}, visibilityScope);
    const andPrefix = whereSql ? `${whereSql} AND` : 'WHERE';

    // 今日新增（按创建日期本地 YYYY-MM-DD 或发生日期今天）
    const allScoped = db.prepare(`SELECT id, category_code, category_name, occur_date, amount, status, _created_at FROM ledger_record ${whereSql}`).all(...params);

    let todayCreatedCount = 0;
    let pendingApprovalCount = 0;
    let monthTotalAmount = 0;
    let totalCount = allScoped.length;
    let approvedMonthAmount = 0;

    const statusDist = {
      draft: 0,
      pending_approval: 0,
      approved: 0,
      rejected: 0,
      voided: 0,
    };

    const categories = this.listCategories({ includeInactive: false });
    const categoryMap = new Map();
    for (const c of categories) {
      categoryMap.set(c.code, {
        category_code: c.code,
        category_name: c.name,
        count: 0,
        total_amount: 0,
      });
    }

    for (const row of allScoped) {
      const createdLocalDay = toShanghaiDateStr(row._created_at);
      if (createdLocalDay === today) {
        todayCreatedCount += 1;
      }
      if (row.status === 'pending_approval') {
        pendingApprovalCount += 1;
      }
      if (row.status !== 'voided' && String(row.occur_date).startsWith(ymPrefix)) {
        monthTotalAmount += Number(row.amount || 0);
        if (row.status === 'approved') {
          approvedMonthAmount += Number(row.amount || 0);
        }
      }
      if (statusDist[row.status] !== undefined) {
        statusDist[row.status] += 1;
      }

      if (!categoryMap.has(row.category_code)) {
        categoryMap.set(row.category_code, {
          category_code: row.category_code,
          category_name: row.category_name,
          count: 0,
          total_amount: 0,
        });
      }
      const bucket = categoryMap.get(row.category_code);
      bucket.count += 1;
      if (row.status !== 'voided') {
        bucket.total_amount = Math.round((bucket.total_amount + Number(row.amount || 0)) * 100) / 100;
      }
    }

    const recentRecords = db
      .prepare(`SELECT * FROM ledger_record ${andPrefix ? whereSql : ''} ORDER BY _updated_at DESC LIMIT 6`)
      .all(...params)
      .map(parseRecordRow);

    return {
      today_created_count: todayCreatedCount,
      pending_approval_count: pendingApprovalCount,
      month_total_amount: Math.round(monthTotalAmount * 100) / 100,
      approved_month_amount: Math.round(approvedMonthAmount * 100) / 100,
      total_count: totalCount,
      current_month: ymPrefix,
      today,
      by_category: Array.from(categoryMap.values()),
      by_status: statusDist,
      recent_records: recentRecords,
    };
  },
};

function toShanghaiDateStr(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    return `${y}-${m}-${day}`;
  } catch {
    return String(isoStr).slice(0, 10);
  }
}

module.exports = {
  LedgerRepository,
  toShanghaiDateStr,
};
