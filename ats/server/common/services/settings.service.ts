import { Injectable } from '@nestjs/common';
import { MysqlService } from '../../database/mysql.service';
import { DEFAULT_MATCH_WEIGHTS, DEFAULT_OFFER_VALID_DAYS, MatchWeights, SETTING_KEYS } from '@shared/api.interface';

const parseValue = (value: unknown) => {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return value; }
};

@Injectable()
export class SettingsService {
  constructor(private readonly db: MysqlService) {}

  async getRaw(key: string): Promise<unknown> {
    const row = await this.db.queryOne<{ value: unknown }>(`SELECT value FROM settings WHERE setting_key = ? LIMIT 1`, [key]);
    return row ? parseValue(row.value) : null;
  }

  async get<T>(key: string, fallback: T): Promise<T> {
    const value = await this.getRaw(key);
    return (value as T) ?? fallback;
  }

  async set(key: string, value: unknown, userId?: string) {
    await this.db.execute(
      `INSERT INTO settings (setting_key, value, updated_by, updated_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP(3)`,
      [key, JSON.stringify(value), userId || null],
    );
  }

  async getMatchWeights(): Promise<MatchWeights> {
    const stored = await this.get<Partial<MatchWeights> | null>(SETTING_KEYS.matchWeights, null);
    return { ...DEFAULT_MATCH_WEIGHTS, ...(stored || {}) };
  }

  async getOfferValidDays(): Promise<number> {
    const days = Number(await this.get<number>(SETTING_KEYS.offerValidDays, DEFAULT_OFFER_VALID_DAYS));
    return days > 0 ? days : DEFAULT_OFFER_VALID_DAYS;
  }

  async getAll() {
    const rows = await this.db.query<{ setting_key: string; value: unknown }>(`SELECT setting_key, value FROM settings`);
    const map: Record<string, unknown> = {};
    for (const row of rows) map[row.setting_key] = parseValue(row.value);
    return {
      offerValidDays: Number(map[SETTING_KEYS.offerValidDays] ?? DEFAULT_OFFER_VALID_DAYS),
      matchWeights: { ...DEFAULT_MATCH_WEIGHTS, ...(map[SETTING_KEYS.matchWeights] as object || {}) },
      maskPolicy: map[SETTING_KEYS.maskPolicy] || 'default',
      notificationChannelNote: map[SETTING_KEYS.notificationChannelNote] || '',
    };
  }
}
