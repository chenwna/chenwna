/**
 * 业务层（Business Service Layer）
 * 封装核心业务规则：
 * 1. 四大强数据校验（台账编号唯一、金额>=0数字、发生日期非空且不晚于当前日期、经办人属于飞书组织成员）
 * 2. 类别动态必填字段权限校验
 * 3. 状态流转机（draft -> pending_approval -> approved / rejected；以及作废 voided）
 * 4. 字段级 Diff 计算并持久化最近 >=20 次变更历史
 * 5. 审批完成触发飞书 Card 2.0 通知经办人
 * 6. Excel 筛选导出生成 (ExcelJS)
 */
const ExcelJS = require('exceljs');
const { LedgerRepository } = require('../data/ledgerRepository');
const { todayStr } = require('../data/database');
const {
  statusLabel,
  getVisibilityScope,
  canViewRecord,
  checkCanEditRecord,
  checkCanSubmitRecord,
  checkCanApproveRecord,
  checkCanDeleteRecord,
} = require('../auth/permission');
const { sendApprovalFeishuNotification } = require('../feishu/feishuClient');

class BizError extends Error {
  constructor(message, statusCode = 400, code = 'BIZ_VALIDATION_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const FIELD_LABELS = {
  ledger_no: '台账编号',
  category_name: '台账类别',
  occur_date: '发生日期',
  amount: '金额',
  handler_name: '经办人',
  department: '所属部门',
  project_name: '关联项目',
  counterparty: '对方单位',
  remark: '备注说明',
  status: '台账状态',
  attachments: '附件列表',
};

function validateLedgerPayload(payload, { existingRecord = null } = {}) {
  // 1. 台账编号校验与唯一性
  const ledgerNo = String(payload.ledger_no || '').trim();
  if (!ledgerNo) {
    throw new BizError('台账编号不能为空');
  }
  const dup = LedgerRepository.findRecordByNo(ledgerNo);
  if (dup && (!existingRecord || dup.id !== existingRecord.id)) {
    throw new BizError(`台账编号「${ledgerNo}」已存在，请保持编号唯一`, 409, 'DUPLICATE_LEDGER_NO');
  }

  // 2. 台账类别校验
  const categoryCode = String(payload.category_code || '').trim();
  if (!categoryCode) {
    throw new BizError('请选择台账类别');
  }
  const category = LedgerRepository.findCategoryByCode(categoryCode);
  if (!category || !category.is_active) {
    throw new BizError(`无效或已停用的台账类别：${categoryCode}`);
  }

  // 3. 发生日期校验：不能为空，格式 YYYY-MM-DD，且不能晚于当前日期
  const occurDate = String(payload.occur_date || '').trim();
  if (!occurDate || !/^\d{4}-\d{2}-\d{2}$/.test(occurDate)) {
    throw new BizError('发生日期不能为空，且须为 YYYY-MM-DD 格式');
  }
  const parsedDate = new Date(`${occurDate}T00:00:00+08:00`);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new BizError('发生日期不是合法的日历日期');
  }
  const maxDate = todayStr();
  if (occurDate > maxDate) {
    throw new BizError(`发生日期（${occurDate}）不能晚于当前日期（${maxDate}）`);
  }

  // 4. 金额校验：必须为大于等于 0 的有效数字
  if (payload.amount === undefined || payload.amount === null || String(payload.amount).trim() === '') {
    throw new BizError('金额不能为空');
  }
  const amountNum = Number(payload.amount);
  if (Number.isNaN(amountNum) || !Number.isFinite(amountNum) || amountNum < 0) {
    throw new BizError('金额必须为大于等于 0 的数字');
  }
  const normalizedAmount = Math.round(amountNum * 100) / 100;

  // 5. 经办人校验：必须来自飞书组织通讯录成员列表
  const handlerOpenId = String(payload.handler_open_id || '').trim();
  if (!handlerOpenId) {
    throw new BizError('请选择经办人（须来自飞书组织成员）');
  }
  const handlerMember = LedgerRepository.findMemberByOpenId(handlerOpenId);
  if (!handlerMember || !handlerMember.is_active || handlerMember.role === 'unauthorized') {
    throw new BizError('所选经办人不属于有效的飞书组织授权成员');
  }

  const department = String(payload.department || handlerMember.department_name || '').trim();
  if (!department) {
    throw new BizError('所属部门不能为空');
  }

  // 6. 类别动态字段必填权限检查
  const requiredFields = category.field_permissions?.requiredFields || [];
  if (requiredFields.includes('project_name') && !String(payload.project_name || '').trim()) {
    throw new BizError(`类别「${category.name}」要求必填「关联项目」`);
  }
  if (requiredFields.includes('counterparty') && !String(payload.counterparty || '').trim()) {
    throw new BizError(`类别「${category.name}」要求必填「对方单位」`);
  }
  if (requiredFields.includes('remark') && !String(payload.remark || '').trim()) {
    throw new BizError(`类别「${category.name}」要求必填「备注说明」`);
  }

  return {
    ledger_no: ledgerNo,
    category_code: category.code,
    category_name: category.name,
    occur_date: occurDate,
    amount: normalizedAmount,
    handler_open_id: handlerMember.open_id,
    handler_name: handlerMember.name,
    department,
    project_name: String(payload.project_name || '').trim(),
    counterparty: String(payload.counterparty || '').trim(),
    remark: String(payload.remark || '').trim(),
    attachments: Array.isArray(payload.attachments) ? payload.attachments : (existingRecord ? existingRecord.attachments : []),
    current_approver_open_id: category.approver_open_id || '',
    current_approver_name: category.approver_name || '',
  };
}

function computeFieldDiffs(before, after) {
  const keys = [
    'ledger_no',
    'category_name',
    'occur_date',
    'amount',
    'handler_name',
    'department',
    'project_name',
    'counterparty',
    'remark',
    'status',
  ];
  const diffs = [];
  for (const k of keys) {
    const bVal = before ? before[k] : null;
    const aVal = after[k];
    if (String(bVal ?? '') !== String(aVal ?? '')) {
      diffs.push({
        field: k,
        label: FIELD_LABELS[k] || k,
        before: bVal ?? null,
        after: aVal ?? null,
      });
    }
  }
  const bAttCount = before && Array.isArray(before.attachments) ? before.attachments.length : 0;
  const aAttCount = Array.isArray(after.attachments) ? after.attachments.length : 0;
  if (bAttCount !== aAttCount) {
    diffs.push({
      field: 'attachments',
      label: '附件数量',
      before: bAttCount,
      after: aAttCount,
    });
  }
  return diffs;
}

const LedgerService = {
  getDashboard(user) {
    const scope = getVisibilityScope(user);
    return LedgerRepository.getDashboardStats(scope);
  },

  listLedgers(user, query) {
    const scope = getVisibilityScope(user);
    return LedgerRepository.queryRecords({
      filters: query,
      visibilityScope: scope,
      page: query.page,
      pageSize: query.page_size,
      sortBy: query.sort_by,
      sortOrder: query.sort_order,
    });
  },

  listPendingApprovals(user, query) {
    if (!['admin', 'approver'].includes(user.role)) {
      throw new BizError('仅审批人或管理员可访问审批工作台', 403, 'FORBIDDEN');
    }
    const filters = {
      ...query,
      only_pending_for_approver: true,
      approver_open_id: user.role === 'approver' ? user.open_id : '',
    };
    return LedgerRepository.queryRecords({
      filters,
      visibilityScope: { mode: 'all', openId: user.open_id },
      page: query.page || 1,
      pageSize: query.page_size || 20,
      sortBy: query.sort_by || '_updated_at',
      sortOrder: query.sort_order || 'desc',
    });
  },

  getLedgerDetail(user, id) {
    const record = LedgerRepository.findRecordById(id);
    if (!record) {
      throw new BizError('台账记录不存在或已被删除', 404, 'NOT_FOUND');
    }
    if (!canViewRecord(user, record)) {
      throw new BizError('无权查看他人非本人经办的台账记录', 403, 'FORBIDDEN_RECORD');
    }
    const approvals = LedgerRepository.listApprovalLogs(id);
    const history = LedgerRepository.listChangeHistory(id, 25);
    return {
      record,
      approvals,
      history,
      permissions: {
        can_edit: checkCanEditRecord(user, record).allowed,
        can_submit: checkCanSubmitRecord(user, record).allowed,
        can_approve: checkCanApproveRecord(user, record).allowed,
        can_void:
          (user.role === 'admin' || record.creator_open_id === user.open_id || record.handler_open_id === user.open_id) &&
          ['draft', 'rejected', 'approved'].includes(record.status),
        can_delete: checkCanDeleteRecord(user, record).allowed,
      },
    };
  },

  createLedger(user, payload) {
    const autoNo = payload.ledger_no && String(payload.ledger_no).trim()
      ? String(payload.ledger_no).trim()
      : LedgerRepository.generateNextLedgerNo();

    const submitImmediately = Boolean(payload.submit_immediately);
    const validated = validateLedgerPayload({
      ...payload,
      ledger_no: autoNo,
      handler_open_id: payload.handler_open_id || user.open_id,
      department: payload.department || user.department_name,
    });

    // 普通成员不可代他人创建非本人经办也非本人关联的台账（若选他人经办，创建人仍是本人，系统允许协同录入，也可限制）
    const initialStatus = submitImmediately ? 'pending_approval' : 'draft';
    const created = LedgerRepository.createRecord(
      {
        ...validated,
        status: initialStatus,
      },
      user
    );

    const diffs = computeFieldDiffs(null, created);
    LedgerRepository.appendChangeHistory({
      ledger_id: created.id,
      ledger_no: created.ledger_no,
      change_type: 'create',
      changed_fields: diffs,
      snapshot_after: created,
      operator: user,
    });

    if (submitImmediately) {
      LedgerRepository.appendApprovalLog({
        ledger_id: created.id,
        ledger_no: created.ledger_no,
        action: 'submit',
        from_status: 'draft',
        to_status: 'pending_approval',
        operator_open_id: user.open_id,
        operator_name: user.name,
        comment: payload.submit_comment || '新建并直接提交审批',
        notify_status: 'skipped',
      });
    }

    return created;
  },

  updateLedger(user, id, payload) {
    const existing = LedgerRepository.findRecordById(id);
    if (!existing) {
      throw new BizError('台账记录不存在', 404, 'NOT_FOUND');
    }
    const perm = checkCanEditRecord(user, existing);
    if (!perm.allowed) {
      throw new BizError(perm.reason, 403, 'EDIT_FORBIDDEN');
    }

    const validated = validateLedgerPayload(
      {
        ledger_no: payload.ledger_no ?? existing.ledger_no,
        category_code: payload.category_code ?? existing.category_code,
        occur_date: payload.occur_date ?? existing.occur_date,
        amount: payload.amount ?? existing.amount,
        handler_open_id: payload.handler_open_id ?? existing.handler_open_id,
        department: payload.department ?? existing.department,
        project_name: payload.project_name ?? existing.project_name,
        counterparty: payload.counterparty ?? existing.counterparty,
        remark: payload.remark ?? existing.remark,
        attachments: payload.attachments ?? existing.attachments,
      },
      { existingRecord: existing }
    );

    const updated = LedgerRepository.updateRecord(
      id,
      {
        ...validated,
        status: existing.status,
      },
      user
    );

    const diffs = computeFieldDiffs(existing, updated);
    if (diffs.length > 0) {
      LedgerRepository.appendChangeHistory({
        ledger_id: updated.id,
        ledger_no: updated.ledger_no,
        change_type: 'update',
        changed_fields: diffs,
        snapshot_after: updated,
        operator: user,
      });
    }

    return updated;
  },

  submitForApproval(user, id, comment = '') {
    const existing = LedgerRepository.findRecordById(id);
    if (!existing) {
      throw new BizError('台账记录不存在', 404, 'NOT_FOUND');
    }
    const perm = checkCanSubmitRecord(user, existing);
    if (!perm.allowed) {
      throw new BizError(perm.reason, 403, 'SUBMIT_FORBIDDEN');
    }

    const cat = LedgerRepository.findCategoryByCode(existing.category_code);
    const updated = LedgerRepository.updateRecord(
      id,
      {
        status: 'pending_approval',
        current_approver_open_id: cat?.approver_open_id || existing.current_approver_open_id,
        current_approver_name: cat?.approver_name || existing.current_approver_name,
      },
      user
    );

    LedgerRepository.appendApprovalLog({
      ledger_id: id,
      ledger_no: existing.ledger_no,
      action: 'submit',
      from_status: existing.status,
      to_status: 'pending_approval',
      operator_open_id: user.open_id,
      operator_name: user.name,
      comment: comment || '提交审批',
      notify_status: 'skipped',
    });

    LedgerRepository.appendChangeHistory({
      ledger_id: id,
      ledger_no: existing.ledger_no,
      change_type: 'submit',
      changed_fields: [
        {
          field: 'status',
          label: '台账状态',
          before: statusLabel(existing.status),
          after: statusLabel('pending_approval'),
        },
      ],
      snapshot_after: updated,
      operator: user,
    });

    return updated;
  },

  async reviewLedger(user, id, { action, comment = '', appBaseUrl = '' }) {
    if (!['approve', 'reject'].includes(action)) {
      throw new BizError('审批动作必须为 approve（批准）或 reject（驳回）');
    }
    const existing = LedgerRepository.findRecordById(id);
    if (!existing) {
      throw new BizError('台账记录不存在', 404, 'NOT_FOUND');
    }
    const perm = checkCanApproveRecord(user, existing);
    if (!perm.allowed) {
      throw new BizError(perm.reason, 403, 'APPROVE_FORBIDDEN');
    }
    if (action === 'reject' && !String(comment || '').trim()) {
      throw new BizError('驳回台账时请填写驳回原因说明');
    }

    const nextStatus = action === 'approve' ? 'approved' : 'rejected';
    const updated = LedgerRepository.updateRecord(id, { status: nextStatus }, user);

    const logId = LedgerRepository.appendApprovalLog({
      ledger_id: id,
      ledger_no: existing.ledger_no,
      action,
      from_status: existing.status,
      to_status: nextStatus,
      operator_open_id: user.open_id,
      operator_name: user.name,
      comment: String(comment || '').trim() || (action === 'approve' ? '审批通过' : '审批驳回'),
      notify_status: 'sending',
    });

    LedgerRepository.appendChangeHistory({
      ledger_id: id,
      ledger_no: existing.ledger_no,
      change_type: action,
      changed_fields: [
        {
          field: 'status',
          label: '台账状态',
          before: statusLabel(existing.status),
          after: statusLabel(nextStatus),
        },
      ],
      snapshot_after: updated,
      operator: user,
    });

    // 通过飞书消息通知经办人
    const notifyResult = await sendApprovalFeishuNotification({
      recipientOpenId: updated.handler_open_id,
      record: updated,
      approved: action === 'approve',
      approverName: user.name,
      comment: String(comment || '').trim(),
      appBaseUrl,
    });

    LedgerRepository.updateApprovalNotifyStatus(
      logId,
      notifyResult.delivered ? `sent:${notifyResult.channel}` : 'failed',
      notifyResult.message_id || ''
    );

    return {
      record: updated,
      notification: notifyResult,
    };
  },

  voidLedger(user, id, reason = '') {
    const existing = LedgerRepository.findRecordById(id);
    if (!existing) {
      throw new BizError('台账记录不存在', 404, 'NOT_FOUND');
    }
    const isOwner = existing.creator_open_id === user.open_id || existing.handler_open_id === user.open_id;
    if (user.role !== 'admin' && !isOwner) {
      throw new BizError('仅管理员或本人可作废台账记录', 403, 'VOID_FORBIDDEN');
    }
    if (existing.status === 'voided') {
      throw new BizError('该台账已处于已作废状态');
    }
    if (existing.status === 'pending_approval' && user.role !== 'admin') {
      throw new BizError('审批中的台账请先由审批人驳回，或联系管理员作废');
    }

    const updated = LedgerRepository.updateRecord(id, { status: 'voided' }, user);
    LedgerRepository.appendApprovalLog({
      ledger_id: id,
      ledger_no: existing.ledger_no,
      action: 'void',
      from_status: existing.status,
      to_status: 'voided',
      operator_open_id: user.open_id,
      operator_name: user.name,
      comment: reason || '台账关闭作废',
      notify_status: 'skipped',
    });

    LedgerRepository.appendChangeHistory({
      ledger_id: id,
      ledger_no: existing.ledger_no,
      change_type: 'void',
      changed_fields: [
        {
          field: 'status',
          label: '台账状态',
          before: statusLabel(existing.status),
          after: statusLabel('voided'),
        },
      ],
      snapshot_after: updated,
      operator: user,
    });

    return updated;
  },

  deleteLedger(user, id) {
    const existing = LedgerRepository.findRecordById(id);
    if (!existing) {
      throw new BizError('台账记录不存在', 404, 'NOT_FOUND');
    }
    const perm = checkCanDeleteRecord(user, existing);
    if (!perm.allowed) {
      throw new BizError(perm.reason, 403, 'DELETE_FORBIDDEN');
    }
    LedgerRepository.deleteRecordById(id);
    return { deleted_id: id, ledger_no: existing.ledger_no };
  },

  async exportExcelBuffer(user, query) {
    const scope = getVisibilityScope(user);
    const records = LedgerRepository.queryAllMatchingRecords({
      filters: query,
      visibilityScope: scope,
      sortBy: query.sort_by || 'occur_date',
      sortOrder: query.sort_order || 'desc',
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = '飞书台账通';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('台账明细', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: '台账编号', key: 'ledger_no', width: 20 },
      { header: '台账类别', key: 'category_name', width: 16 },
      { header: '发生日期', key: 'occur_date', width: 14 },
      { header: '金额（元）', key: 'amount', width: 16 },
      { header: '状态', key: 'status_text', width: 12 },
      { header: '经办人', key: 'handler_name', width: 18 },
      { header: '所属部门', key: 'department', width: 22 },
      { header: '关联项目', key: 'project_name', width: 26 },
      { header: '对方单位', key: 'counterparty', width: 26 },
      { header: '当前审批人', key: 'current_approver_name', width: 18 },
      { header: '创建人', key: 'creator_name', width: 16 },
      { header: '创建时间', key: 'created_at', width: 22 },
      { header: '最后修改人', key: 'updater_name', width: 16 },
      { header: '最后修改时间', key: 'updated_at', width: 22 },
      { header: '备注', key: 'remark', width: 36 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.height = 26;
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF3370FF' },
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

    for (const r of records) {
      const row = sheet.addRow({
        ledger_no: r.ledger_no,
        category_name: r.category_name,
        occur_date: r.occur_date,
        amount: Number(r.amount || 0),
        status_text: statusLabel(r.status),
        handler_name: r.handler_name,
        department: r.department,
        project_name: r.project_name || '-',
        counterparty: r.counterparty || '-',
        current_approver_name: r.current_approver_name || '-',
        creator_name: r.creator_name,
        created_at: formatLocalTime(r._created_at),
        updater_name: r.updater_name,
        updated_at: formatLocalTime(r._updated_at),
        remark: r.remark || '',
      });
      row.getCell('amount').numFmt = '#,##0.00';
      row.alignment = { vertical: 'middle' };
    }

    // 底部合计行
    const totalAmount = records.reduce((acc, item) => acc + Number(item.amount || 0), 0);
    const summaryRow = sheet.addRow({
      ledger_no: `合计（共 ${records.length} 条）`,
      amount: Math.round(totalAmount * 100) / 100,
    });
    summaryRow.font = { bold: true };
    summaryRow.getCell('amount').numFmt = '#,##0.00';

    const buffer = await workbook.xlsx.writeBuffer();
    return { buffer, count: records.length };
  },
};

function formatLocalTime(isoStr) {
  if (!isoStr) return '';
  try {
    return new Date(isoStr).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
  } catch {
    return isoStr;
  }
}

module.exports = {
  LedgerService,
  BizError,
  validateLedgerPayload,
};
