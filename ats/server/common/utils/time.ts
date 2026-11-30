export const asDate = (value: Date | string | null | undefined): Date | null => {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
};

export const iso = (value: Date | string | null | undefined): string | null => {
  const date = asDate(value);
  return date ? date.toISOString() : null;
};

export const addDays = (date: Date, days: number) => {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
};

export const dateOnly = (value: Date | string | null | undefined): string | null => {
  const date = asDate(value);
  return date ? date.toISOString().slice(0, 10) : null;
};

export const startOfDay = (date = new Date()) => {
  const d = new Date(date.getTime());
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

export const daysAgo = (days: number) => addDays(startOfDay(new Date()), -days);

export const minutesBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60000);
