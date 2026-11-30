/**
 * 权限层（Permission & Auth Layer）
 * 实现飞书身份认证中间件 + RBAC 角色守卫 + 记录级数据访问边界校验
 *
 * 四类角色定义：
 * - admin（管理员）：管理字段与类别、查看全量数据、删除已关闭/作废记录、配置审批人、审批台账
 * - approver（审批人）：查看待审批台账并进行批准/驳回，也可管理本人经办/创建的台账
 * - member（普通成员）：新增台账、编辑本人未审批（草稿/已驳回）台账、提交审批、查看本人相关台账
 * - unauthorized（未授权用户）：拒绝访问任何系统业务数据（HTTP 403）
 */
const { LedgerRepository } = require('../data/ledgerRepository');
const { resolveUserByAuthCode } = require('../feishu/feishuClient');

/**
 * 身份认证中间件：解析当前飞书登录用户
 * 支持优先级：
 * 1. Authorization: Bearer <feishu_auth_code>（飞书工作台免登授权码）
 * 2. X-Feishu-Open-Id 请求头（飞书插件容器网关透传 / 演示角色切换器）
 * 3. Query 参数 _open_id（用于文件导出下载链接鉴权）
 */
async function authenticateFeishuUser(req, res, next) {
  try {
    let openId = req.headers['x-feishu-open-id'] || req.query._open_id || '';

    const authHeader = req.headers.authorization || '';
    if (!openId && authHeader.startsWith('Bearer ')) {
      const tokenOrCode = authHeader.slice(7).trim();
      if (tokenOrCode.startsWith('ou_')) {
        openId = tokenOrCode;
      } else if (tokenOrCode) {
        const resolved = await resolveUserByAuthCode(tokenOrCode);
        if (resolved && resolved.openId) {
          openId = resolved.openId;
          const existing = LedgerRepository.findMemberByOpenId(openId);
          if (!existing) {
            LedgerRepository.upsertMember(
              {
                open_id: resolved.openId,
                name: resolved.name,
                en_name: resolved.enName,
                avatar_url: resolved.avatarUrl,
                email: resolved.email,
                department_name: '飞书同步部门',
                role: 'member',
              },
              resolved.openId
            );
          }
        }
      }
    }

    // 默认回退到系统首个管理员（本地在飞书工作台直接打开时免配置即刻可用）
    if (!openId) {
      const members = LedgerRepository.listMembers({ activeOnly: true });
      const defaultAdmin = members.find((m) => m.role === 'admin') || members[0];
      if (defaultAdmin) {
        openId = defaultAdmin.open_id;
      }
    }

    if (!openId) {
      return res.status(401).json({
        ok: false,
        code: 'UNAUTHENTICATED',
        message: '未检测到有效的飞书登录身份，请从飞书工作台重新打开应用',
      });
    }

    const member = LedgerRepository.findMemberByOpenId(openId);
    if (!member || !member.is_active || member.role === 'unauthorized') {
      return res.status(403).json({
        ok: false,
        code: 'FORBIDDEN_UNAUTHORIZED_USER',
        message: '当前飞书账号未获授权访问台账管理系统，请联系系统管理员开通权限',
        user: member
          ? { open_id: member.open_id, name: member.name, department_name: member.department_name, role: 'unauthorized' }
          : { open_id: openId, role: 'unauthorized' },
      });
    }

    req.user = {
      id: member.id,
      open_id: member.open_id,
      name: member.name,
      en_name: member.en_name,
      department_id: member.department_id,
      department_name: member.department_name,
      role: member.role, // 'admin' | 'approver' | 'member'
      avatar_url: member.avatar_url,
      email: member.email,
    };

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * 角色权限守卫工厂
 */
function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ ok: false, code: 'UNAUTHENTICATED', message: '未登录' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        ok: false,
        code: 'INSUFFICIENT_ROLE',
        message: `权限不足：该操作仅限【${allowedRoles.map(roleLabel).join(' / ')}】执行`,
      });
    }
    next();
  };
}

function roleLabel(role) {
  const map = {
    admin: '管理员',
    approver: '审批人',
    member: '普通成员',
    unauthorized: '未授权用户',
  };
  return map[role] || role;
}

/**
 * 计算当前用户的列表查询数据可见范围
 */
function getVisibilityScope(user) {
  if (user.role === 'admin') {
    return { mode: 'all', openId: user.open_id };
  }
  if (user.role === 'approver') {
    return { mode: 'approver', openId: user.open_id };
  }
  return { mode: 'member', openId: user.open_id };
}

/**
 * 判断用户是否有权查看单条台账详情
 */
function canViewRecord(user, record) {
  if (!user || !record) return false;
  if (user.role === 'admin') return true;
  if (record.creator_open_id === user.open_id || record.handler_open_id === user.open_id) {
    return true;
  }
  if (user.role === 'approver') {
    if (
      record.current_approver_open_id === user.open_id ||
      ['pending_approval', 'approved', 'rejected'].includes(record.status)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * 判断用户是否有权编辑单条台账：
 * - 仅限未审批状态（草稿 draft、已驳回 rejected 可修改后重提；待审批/已审批/已作废不可直接编辑）
 * - 普通成员仅能编辑本人创建或本人经办的记录；管理员可编辑未审批记录
 */
function checkCanEditRecord(user, record) {
  if (!['draft', 'rejected'].includes(record.status)) {
    return {
      allowed: false,
      reason: `当前状态为「${statusLabel(record.status)}」，仅草稿或已驳回（未审批通过）状态的台账支持编辑`,
    };
  }
  const isOwner = record.creator_open_id === user.open_id || record.handler_open_id === user.open_id;
  if (user.role !== 'admin' && !isOwner) {
    return {
      allowed: false,
      reason: '普通成员或非本人记录无权修改他人台账',
    };
  }
  return { allowed: true };
}

/**
 * 判断用户是否有权提交审批
 */
function checkCanSubmitRecord(user, record) {
  if (!['draft', 'rejected'].includes(record.status)) {
    return {
      allowed: false,
      reason: `仅「草稿」或「已驳回」状态的台账可提交审批，当前状态：${statusLabel(record.status)}`,
    };
  }
  const isOwner = record.creator_open_id === user.open_id || record.handler_open_id === user.open_id;
  if (user.role !== 'admin' && !isOwner) {
    return {
      allowed: false,
      reason: '仅台账创建人、经办人或管理员可提交审批',
    };
  }
  return { allowed: true };
}

/**
 * 判断用户是否有权审批（批准/驳回）台账
 */
function checkCanApproveRecord(user, record) {
  if (record.status !== 'pending_approval') {
    return {
      allowed: false,
      reason: `仅「待审批」状态的台账可执行审批操作，当前状态：${statusLabel(record.status)}`,
    };
  }
  if (!['admin', 'approver'].includes(user.role)) {
    return {
      allowed: false,
      reason: '当前账号无审批权限，仅审批人或管理员可执行批准/驳回',
    };
  }
  if (
    user.role === 'approver' &&
    record.current_approver_open_id &&
    record.current_approver_open_id !== user.open_id
  ) {
    return {
      allowed: false,
      reason: `该台账指定审批人为「${record.current_approver_name}」，您不是当前节点指定审批人`,
    };
  }
  return { allowed: true };
}

/**
 * 判断用户是否有权删除台账：
 * 需求强约束：仅管理员可删除已关闭或作废记录（status === 'voided'）
 */
function checkCanDeleteRecord(user, record) {
  if (user.role !== 'admin') {
    return {
      allowed: false,
      reason: '仅系统管理员可删除台账记录',
    };
  }
  if (record.status !== 'voided') {
    return {
      allowed: false,
      reason: '为保障审计合规，管理员仅可删除「已作废（已关闭）」状态的台账记录；请先将记录作废后再删除',
    };
  }
  return { allowed: true };
}

function statusLabel(status) {
  const map = {
    draft: '草稿',
    pending_approval: '待审批',
    approved: '已审批',
    rejected: '已驳回',
    voided: '已作废',
  };
  return map[status] || status;
}

module.exports = {
  authenticateFeishuUser,
  requireRoles,
  roleLabel,
  statusLabel,
  getVisibilityScope,
  canViewRecord,
  checkCanEditRecord,
  checkCanSubmitRecord,
  checkCanApproveRecord,
  checkCanDeleteRecord,
};
