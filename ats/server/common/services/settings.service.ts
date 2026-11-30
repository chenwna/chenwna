import { Injectable } from '@nestjs/common';
import { MysqlService } from '../../database/mysql.service';
import {
  DEFAULT_MATCH_WEIGHTS,
  DEFAULT_OFFER_VALID_DAYS,
  MatchWeights,
  SETTING_KEYS,
} from '@shared/api.interface';

@Injectable()
export class SettingsService {
  constructor(private readonly db: MysqlService) {}

  async getRaw(key: string): Promise<unknown> {
    const row = await this.db.queryOne<{ value: unknown }>(
      `SELECT value FROM settings WHERE setting_key = ? LIMIT 1`,
      [key],
    );
    if (!row) return null;
    if (typeof row.value === 'string') {
      try {
        return JSON.parse(row.value);
      } catch {
        return row.value;
      }
    }
    return row.value;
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
    const days = await this.get<number>(SETTING_KEYS.offerValidDays, DEFAULT_OFFER_VALID_DAYS);
    return Number(days) > 0 ? Number(days) : DEFAULT_OFFER_VALID_DAYS;
  }

  async getAll() {
    const rows = await this.db.query<{ setting_key: string; value: unknown; updated_at: Date }>(
      `SELECT setting_key, value, updated_at FROM settings`,
    );
    const map: Record<string, unknown> = {};
    for (const row of rows) {
      if (typeof row.value === 'string') {
        try {
          map[row.setting_key] = JSON.parse(row.value);
        } catch {
          map[row.setting_key] = row.value;
        }
      } else {
        map[row.setting_key] = row.value;
      }
    }
    return {
      offerValidDays: Number(map[SETTING_KEYS.offerValidDays] ?? DEFAULT_OFFER_VALID_DAYS),
      matchWeights: { ...DEFAULT_MATCH_WEIGHTS, ...(map[SETTING_KEYS.matchWeights] as object || {}) },
      maskPolicy: map[SETTING_KEYS.maskPolicy] || 'default',
      notificationChannelNote: map[SETTING_KEYS.notificationChannelNote] || '',
    };
  }
}
