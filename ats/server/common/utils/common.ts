export interface PageQuery {
  page: number;
  pageSize: number;
  offset: number;
}

export const parsePage = (query: Record<string, unknown>): PageQuery => {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
  return { page, pageSize, offset: (page - 1) * pageSize };
};

export const paginated = <T>(items: T[], total: number, page: number, pageSize: number) => ({
  items,
  total: Number(total) || 0,
  page,
  pageSize,
});

export const csvEscape = (value: unknown) => {
  if (value == null) return '';
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

export const toCsv = (headers: { key: string; label: string }[], rows: Record<string, unknown>[]) => {
  const lines = [headers.map((h) => csvEscape(h.label)).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h.key])).join(','));
  }
  return `\ufeff${lines.join('\r\n')}`;
};
