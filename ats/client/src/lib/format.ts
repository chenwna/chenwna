export const fmtDateTime = (value?: string | Date | null) => {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
};

export const fmtDate = (value?: string | Date | null) => {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' });
};

export const fmtMoney = (value?: number | string | null) => {
  if (value == null || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  return num.toLocaleString('zh-CN');
};

export const fmtSalary = (min?: number | string | null, max?: number | string | null) => {
  if (min == null && max == null) return '面议';
  return `${fmtMoney(min)}-${fmtMoney(max)} 元/月`;
};

export const relativeHours = (hours?: number | string | null) => {
  const value = Number(hours || 0);
  if (value < 1) return '刚刚';
  if (value < 24) return `${value} 小时前`;
  return `${Math.floor(value / 24)} 天前`;
};

export const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const input = document.createElement('textarea');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    input.remove();
    return true;
  }
};
