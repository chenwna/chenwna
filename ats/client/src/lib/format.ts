import dayjs from 'dayjs';

type DateInput = string | number | Date | null | undefined;

const EMPTY = '—';

/** 2026-12-01 */
export function fmtDate(value: DateInput, fallback = EMPTY): string {
  if (value === undefined || value === null || value === '') return fallback;
  const d = dayjs(value);
  return d.isValid() ? d.format('YYYY-MM-DD') : fallback;
}

/** 2026-12-01 14:30 */
export function fmtDateTime(value: DateInput, fallback = EMPTY): string {
  if (value === undefined || value === null || value === '') return fallback;
  const d = dayjs(value);
  return d.isValid() ? d.format('YYYY-MM-DD HH:mm') : fallback;
}

/** ¥12,000（非数字原样返回） */
export function fmtMoney(value: number | string | null | undefined, fallback = EMPTY): string {
  if (value === undefined || value === null || value === '') return fallback;
  const num = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  if (!Number.isFinite(num)) return String(value);
  return `¥${num.toLocaleString('zh-CN')}`;
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = typeof value === 'number' ? value : Number(String(value).replace(/[,，\s]/g, ''));
  return Number.isFinite(num) ? num : null;
}

function salaryText(num: number): string {
  return num >= 1000 ? `${Math.round((num / 1000) * 10) / 10}K` : `${num}元`;
}

/**
 * 薪资展示：
 * - fmtSalary(12000, 20000)        -> 12K-20K/月
 * - fmtSalary({min,max})           -> 12K-20K/月
 * - fmtSalary("12-20K")            -> 12-20K
 * - fmtSalary(null)                -> 面议
 */
export type SalaryInput =
  | number
  | string
  | { min?: number | string | null; max?: number | string | null }
  | null
  | undefined;

export function fmtSalary(min: SalaryInput, max?: number | string | null, unit = '月'): string {
  if (typeof min === 'object' && min !== null) {
    return fmtSalary(min.min, min.max, unit);
  }

  const value = min as number | string | null | undefined;
  const minNum = toNumber(value);
  const maxNum = toNumber(max);

  if (minNum === null && maxNum === null) {
    if (typeof value === 'string' && value.trim()) return value;
    return '面议';
  }
  if (minNum !== null && maxNum !== null && minNum !== maxNum) {
    return `${salaryText(minNum)}-${salaryText(maxNum)}/${unit}`;
  }
  const single = minNum ?? maxNum ?? 0;
  return `${salaryText(single)}/${unit}`;
}

/** 相对时间：刚刚 / 3 小时前 / 2 天前；未来时间显示“3 小时后” */
export function relativeHours(value: DateInput, fallback = EMPTY): string {
  if (value === undefined || value === null || value === '') return fallback;
  const d = dayjs(value);
  if (!d.isValid()) return fallback;

  const diffMs = Date.now() - d.valueOf();
  const future = diffMs < 0;
  const minutes = Math.round(Math.abs(diffMs) / 60_000);

  if (minutes < 1) return '刚刚';
  if (minutes < 60) return future ? `${minutes} 分钟后` : `${minutes} 分钟前`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return future ? `${hours} 小时后` : `${hours} 小时前`;

  const days = Math.round(hours / 24);
  if (days < 30) return future ? `${days} 天后` : `${days} 天前`;

  return d.format('YYYY-MM-DD');
}

/** 触发浏览器下载 */
export function downloadBlob(data: Blob | ArrayBuffer | string, filename: string, mime = 'text/csv'): void {
  const blob =
    data instanceof Blob
      ? data
      : new Blob([data as ArrayBuffer | string], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** 复制文本，返回是否成功 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 降级到 execCommand
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
