/**
 * 接口层（API Router Layer）
 * 统一挂载飞书身份鉴权与 RBAC 校验，返回规范 JSON 结构：{ ok: true, data, message }
 */
const express = require('express');
const multer = require('multer');
const path = require('node:path');
const fs = require('node:fs');
const { DATA_DIR } = require('../data/database');
const { LedgerRepository } = require('../data/ledgerRepository');
const { LedgerService, BizError } = require('../services/ledgerService');
const { authenticateFeishuUser, requireRoles } = require('../auth/permission');
const { FEISHU_APP_ID } = require('../feishu/feishuClient');

const router = express.Router();

const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '') || '.bin';
    const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
});

// 公开健康检查与演示身份列表（仅用于工作台插件调试切换角色，生产环境可通过环境变量关闭）
router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'feishu-ledger', timestamp: new Date().toISOString() });
});

router.get('/auth/demo-accounts', (_req, res) => {
  const all = LedgerRepository.listMembers({ activeOnly: true }).map((m) => ({
    open_id: m.open_id,
    name: m.name,
    department_name: m.department_name,
    role: m.role,
    avatar_url: m.avatar_url,
  }));
  res.json({ ok: true, data: { app_id: FEISHU_APP_ID, accounts: all } });
});

// 以下全部业务接口强制要求通过飞书身份认证与授权检查
router.use(authenticateFeishuUser);

// 1. 获取当前登录飞书员工身份、部门、角色及系统基础元数据
router.get('/auth/me', (req, res) => {
  const categories = LedgerRepository.listCategories({ includeInactive: req.user.role === 'admin' });
  const orgMembers = LedgerRepository.listMembers({ activeOnly: true })
    .filter((m) => m.role !== 'unauthorized')
    .map((m) => ({
      open_id: m.open_id,
      name: m.name,
      department_id: m.department_id,
      department_name: m.department_name,
      role: m.role,
    }));

  res.json({
    ok: true,
    data: {
      user: req.user,
      feishu_app_id: FEISHU_APP_ID,
      categories,
      org_members: orgMembers,
    },
  });
});

// 2. 首页数据看板统计
router.get('/dashboard/stats', (req, res, next) => {
  try {
    const stats = LedgerService.getDashboard(req.user);
    res.json({ ok: true, data: stats });
  } catch (err) {
    next(err);
  }
});

// 3. 生成下一个可用台账编号
router.get('/ledgers/next-no', (_req, res) => {
  const nextNo = LedgerRepository.generateNextLedgerNo();
  res.json({ ok: true, data: { ledger_no: nextNo } });
});

// 4. 筛选结果导出为 Excel 文件（必须定义在 /ledgers/:id 之前）
router.get('/ledgers/export', async (req, res, next) => {
  try {
    const { buffer } = await LedgerService.exportExcelBuffer(req.user, req.query);
    const filename = `飞书台账明细_${new Date().toISOString().slice(0, 10)}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    next(err);
  }
});

// 5. 待审批列表（审批工作台专用）
router.get('/approvals/pending', requireRoles('admin', 'approver'), (req, res, next) => {
  try {
    const data = LedgerService.listPendingApprovals(req.user, req.query);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// 6. 台账分页列表与多维筛选（默认每页 20 条，上限 100 条）
router.get('/ledgers', (req, res, next) => {
  try {
    const data = LedgerService.listLedgers(req.user, req.query);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// 7. 台账详情（含审批记录 + 最近变更历史）
router.get('/ledgers/:id', (req, res, next) => {
  try {
    const data = LedgerService.getLedgerDetail(req.user, req.params.id);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

// 8. 新增台账
router.post('/ledgers', (req, res, next) => {
  try {
    const record = LedgerService.createLedger(req.user, req.body || {});
    res.status(201).json({
      ok: true,
      message: record.status === 'pending_approval' ? '台账已创建并提交审批' : '台账草稿已保存',
      data: record,
    });
  } catch (err) {
    next(err);
  }
});

// 9. 编辑台账（仅限未审批状态）
router.put('/ledgers/:id', (req, res, next) => {
  try {
    const record = LedgerService.updateLedger(req.user, req.params.id, req.body || {});
    res.json({
      ok: true,
      message: '台账修改已保存',
      data: record,
    });
  } catch (err) {
    next(err);
  }
});

// 10. 提交审批
router.post('/ledgers/:id/submit', (req, res, next) => {
  try {
    const record = LedgerService.submitForApproval(req.user, req.params.id, req.body?.comment || '');
    res.json({
      ok: true,
      message: '已提交审批，等待审批人处理',
      data: record,
    });
  } catch (err) {
    next(err);
  }
});

// 11. 审批通过 / 驳回（并自动发送飞书消息通知经办人）
router.post('/ledgers/:id/review', requireRoles('admin', 'approver'), async (req, res, next) => {
  try {
    const appBaseUrl = `${req.protocol}://${req.get('host')}/`;
    const result = await LedgerService.reviewLedger(req.user, req.params.id, {
      action: req.body?.action,
      comment: req.body?.comment || '',
      appBaseUrl,
    });
    const actionWord = req.body?.action === 'approve' ? '审批已批准' : '台账已驳回';
    res.json({
      ok: true,
      message: `${actionWord}，已通过飞书通知经办人「${result.record.handler_name}」`,
      data: result,
    });
  } catch (err) {
    next(err);
  }
});

// 12. 作废台账
router.post('/ledgers/:id/void', (req, res, next) => {
  try {
    const record = LedgerService.voidLedger(req.user, req.params.id, req.body?.reason || '');
    res.json({
      ok: true,
      message: '台账已标记为作废状态',
      data: record,
    });
  } catch (err) {
    next(err);
  }
});

// 13. 删除台账（仅管理员可删除已关闭/作废记录）
router.delete('/ledgers/:id', requireRoles('admin'), (req, res, next) => {
  try {
    const result = LedgerService.deleteLedger(req.user, req.params.id);
    res.json({
      ok: true,
      message: `已彻底删除作废台账 ${result.ledger_no}`,
      data: result,
    });
  } catch (err) {
    next(err);
  }
});

// 14. 附件上传接口
router.post('/attachments/upload', upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) {
      throw new BizError('请选择需要上传的附件文件');
    }
    const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    res.json({
      ok: true,
      message: '附件上传成功',
      data: {
        name: originalName || req.file.originalname,
        url: `/uploads/${req.file.filename}`,
        size: req.file.size,
        mimeType: req.file.mimetype,
        uploadedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ================= 系统管理接口（仅管理员 admin） =================

// 15. 获取全部台账类别配置
router.get('/admin/categories', requireRoles('admin'), (_req, res) => {
  const items = LedgerRepository.listCategories({ includeInactive: true });
  res.json({ ok: true, data: items });
});

// 16. 新增台账类别
router.post('/admin/categories', requireRoles('admin'), (req, res, next) => {
  try {
    const { code, name, description, approver_open_id, field_permissions } = req.body || {};
    if (!code || !name) {
      throw new BizError('类别编码与类别名称不能为空');
    }
    const cleanCode = String(code).trim().toUpperCase();
    if (LedgerRepository.findCategoryByCode(cleanCode)) {
      throw new BizError(`类别编码 ${cleanCode} 已存在`, 409);
    }
    let approverName = '';
    if (approver_open_id) {
      const m = LedgerRepository.findMemberByOpenId(approver_open_id);
      approverName = m ? m.name : '';
    }
    const created = LedgerRepository.createCategory(
      {
        code: cleanCode,
        name: String(name).trim(),
        description: String(description || '').trim(),
        approver_open_id: approver_open_id || '',
        approver_name: approverName,
        field_permissions: field_permissions || { requiredFields: [], hiddenFields: [], readonlyForMember: [] },
      },
      req.user.open_id
    );
    res.status(201).json({ ok: true, message: '台账类别已创建', data: created });
  } catch (err) {
    next(err);
  }
});

// 17. 更新台账类别（审批人绑定、字段权限、启用状态）
router.put('/admin/categories/:id', requireRoles('admin'), (req, res, next) => {
  try {
    const body = req.body || {};
    let approverName = body.approver_name;
    if (body.approver_open_id !== undefined) {
      const m = body.approver_open_id ? LedgerRepository.findMemberByOpenId(body.approver_open_id) : null;
      approverName = m ? m.name : '';
    }
    const updated = LedgerRepository.updateCategory(
      req.params.id,
      {
        ...body,
        approver_name: approverName,
      },
      req.user.open_id
    );
    if (!updated) throw new BizError('台账类别不存在', 404);
    res.json({ ok: true, message: '类别与字段权限配置已更新', data: updated });
  } catch (err) {
    next(err);
  }
});

// 18. 管理员管理飞书成员角色与授权状态
router.get('/admin/members', requireRoles('admin'), (_req, res) => {
  const members = LedgerRepository.listMembers({ activeOnly: false });
  res.json({ ok: true, data: members });
});

router.post('/admin/members', requireRoles('admin'), (req, res, next) => {
  try {
    const { open_id, name, department_name, role, email } = req.body || {};
    if (!open_id || !name) {
      throw new BizError('飞书 OpenID 与姓名不能为空');
    }
    if (!['admin', 'approver', 'member', 'unauthorized'].includes(role)) {
      throw new BizError('无效的角色类型');
    }
    const saved = LedgerRepository.upsertMember(
      {
        open_id: String(open_id).trim(),
        name: String(name).trim(),
        department_name: String(department_name || '综合管理部').trim(),
        role,
        email: String(email || '').trim(),
        is_active: true,
      },
      req.user.open_id
    );
    res.json({ ok: true, message: '飞书成员角色授权已保存', data: saved });
  } catch (err) {
    next(err);
  }
});

module.exports = {
  apiRouter: router,
  UPLOAD_DIR,
};
