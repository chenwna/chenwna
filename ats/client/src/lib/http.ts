import axios from 'axios';

/** 本地演示身份：请求头 x-dev-user-id 的存储键 */
export const DEV_USER_STORAGE_KEY = 'ats.devUserId';
export const DEFAULT_DEV_USER_ID = 'u-admin';

/** 读取当前演示账号 ID（默认 u-admin） */
export function getDevUserId(): string {
  if (typeof window === 'undefined') return DEFAULT_DEV_USER_ID;
  return window.localStorage.getItem(DEV_USER_STORAGE_KEY) || DEFAULT_DEV_USER_ID;
}

/** 持久化演示账号 ID；切换后下一次请求即生效 */
export function setDevUserId(id: string): void {
  if (typeof window === 'undefined') return;
  if (id) {
    window.localStorage.setItem(DEV_USER_STORAGE_KEY, id);
  } else {
    window.localStorage.removeItem(DEV_USER_STORAGE_KEY);
  }
}

/**
 * 全局 axios 实例：baseURL 固定 /api，自动附带本地演示身份头。
 * 管理端与候选人端共用；候选人端接口不需要该头，服务端会忽略。
 */
export const http = axios.create({
  baseURL: '/api',
  timeout: 30_000,
});

http.interceptors.request.use((config) => {
  config.headers.set('x-dev-user-id', getDevUserId());
  return config;
});

/** 将 snake_case key 递归补一份 camelCase 别名，兼容不同页面的字段命名。 */
const toCamelKey = (key: string) => key.replace(/_([a-z0-9])/g, (_m, ch: string) => ch.toUpperCase());

function camelizePayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(camelizePayload);
  if (value && typeof value === 'object' && !(value instanceof Date) && !(value instanceof Blob)) {
    const out: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      const child = camelizePayload(raw);
      out[key] = child;
      const camelKey = toCamelKey(key);
      if (camelKey !== key && !(camelKey in out)) out[camelKey] = child;
    }
    return out;
  }
  return value;
}

http.interceptors.response.use((response) => {
  if (response.config.responseType && response.config.responseType !== 'json') return response;
  if (response.data && typeof response.data === 'object' && !(response.data instanceof Blob)) {
    response.data = camelizePayload(response.data);
  }
  return response;
});

/**
 * 拼接查询串：跳过 undefined / null / 空字符串，数组按重复 key 展开。
 * 返回以 `?` 开头的结果，可直接拼到 URL 上；没有有效参数时返回空串。
 */
export function qs(params?: Record<string, unknown> | null): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === undefined || item === null || item === '') continue;
        search.append(key, String(item));
      }
      continue;
    }
    search.append(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}
