/**
 * 前端飞书插件桥接与统一请求客户端
 * 1. 检测飞书容器环境（window.h5sdk / window.tt），支持 tt.requestAuthCode 免登授权码获取
 * 2. 支持飞书容器内标题同步与消息外跳深链（?ledgerId=xxx 自动打开台账详情）
 * 3. 支持调试态快速切换“管理员 / 审批人 / 普通成员 / 未授权访客”验证 RBAC 隔离
 */
const STORAGE_KEY_OPEN_ID = 'feishu_ledger_active_open_id';

let cachedAuthCode = '';

export function getSelectedOpenId() {
  return localStorage.getItem(STORAGE_KEY_OPEN_ID) || '';
}

export function setSelectedOpenId(openId) {
  if (!openId) {
    localStorage.removeItem(STORAGE_KEY_OPEN_ID);
  } else {
    localStorage.setItem(STORAGE_KEY_OPEN_ID, openId);
  }
}

export function isInFeishuClient() {
  const ua = navigator.userAgent || '';
  return /Lark|Feishu/i.test(ua) || Boolean(window.h5sdk || window.tt?.requestAuthCode);
}

export async function tryFeishuSilentLogin(appId) {
  if (!appId || !window.tt?.requestAuthCode) return '';
  return new Promise((resolve) => {
    try {
      const invoke = () => {
        window.tt.requestAuthCode({
          appId,
          success: (res) => {
            cachedAuthCode = res?.code || '';
            resolve(cachedAuthCode);
          },
          fail: () => resolve(''),
        });
      };
      if (window.h5sdk?.ready) {
        window.h5sdk.ready(invoke);
      } else {
        invoke();
      }
    } catch {
      resolve('');
    }
  });
}

export function syncFeishuNavTitle(title) {
  document.title = `${title} - 飞书台账通`;
  try {
    if (window.h5sdk?.biz?.navigation?.setTitle) {
      window.h5sdk.biz.navigation.setTitle({ title });
    }
  } catch {
    // 浏览器环境忽略
  }
}

export async function apiRequest(path, options = {}) {
  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  const selectedOpenId = getSelectedOpenId();
  if (selectedOpenId) {
    headers['X-Feishu-Open-Id'] = selectedOpenId;
  } else if (cachedAuthCode) {
    headers.Authorization = `Bearer ${cachedAuthCode}`;
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({ ok: false, message: '服务响应解析失败' }));
  if (!res.ok || !data.ok) {
    const err = new Error(data.message || `请求失败 (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    err.payload = data;
    throw err;
  }
  return data;
}

export function buildExportUrl(filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      params.set(k, String(v).trim());
    }
  });
  const openId = getSelectedOpenId();
  if (openId) {
    params.set('_open_id', openId);
  }
  return `/api/ledgers/export?${params.toString()}`;
}

export const STATUS_META = {
  draft: {
    label: '草稿',
    bg: 'bg-[#F2F3F5]',
    text: 'text-[#646A73]',
    dot: 'bg-[#8F959E]',
  },
  pending_approval: {
    label: '待审批',
    bg: 'bg-[#FFF7E8]',
    text: 'text-[#FF7D00]',
    dot: 'bg-[#FF7D00]',
  },
  approved: {
    label: '已审批',
    bg: 'bg-[#E8FFEA]',
    text: 'text-[#00B42A]',
    dot: 'bg-[#00B42A]',
  },
  rejected: {
    label: '已驳回',
    bg: 'bg-[#FFECE8]',
    text: 'text-[#F53F3F]',
    dot: 'bg-[#F53F3F]',
  },
  voided: {
    label: '已作废',
    bg: 'bg-[#E5E6EB]',
    text: 'text-[#4E5969]',
    dot: 'bg-[#4E5969]',
  },
};

export const ROLE_META = {
  admin: { label: '管理员', badge: 'bg-[#E8F3FF] text-[#3370FF] border-[#BEDAFF]' },
  approver: { label: '审批人', badge: 'bg-[#FFF7E8] text-[#FF7D00] border-[#FFD591]' },
  member: { label: '普通成员', badge: 'bg-[#E8FFEA] text-[#00B42A] border-[#AFF0B5]' },
  unauthorized: { label: '未授权用户', badge: 'bg-[#FFECE8] text-[#F53F3F] border-[#FDCDC5]' },
};

export function formatMoney(val) {
  const num = Number(val || 0);
  return `¥ ${num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDateTime(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('zh-CN', {
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}
