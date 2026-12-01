import { BadRequestException, Body, Controller, Get, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { SettingsService } from '../../common/services/settings.service';
import { MatchScoreService } from '../../common/services/match-score.service';
import { AuditService } from '../../common/services/audit.service';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { DEFAULT_MATCH_WEIGHTS, MATCH_WEIGHT_KEYS, SETTING_KEYS } from '@shared/api.interface';
import { actorOf } from '../shared/ats.util';

@Controller('api/admin/settings')
@RequirePermissions('settings.manage')
export class SettingsAdminController {
  constructor(
    private readonly settings: SettingsService,
    private readonly match: MatchScoreService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async get() {
    return this.settings.getAll();
  }

  @Put()
  async update(@Body() body: any, @Req() req: Request) {
    const before = await this.settings.getAll();
    const userId = actorOf(req).id || undefined;
    if (body.offerValidDays !== undefined) {
      const days = Number(body.offerValidDays);
      if (!Number.isFinite(days) || days <= 0) throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Offer 有效期必须为正整数' });
      await this.settings.set(SETTING_KEYS.offerValidDays, Math.floor(days), userId);
    }
    let weightsChanged = false;
    if (body.matchWeights !== undefined) {
      const weights = { ...DEFAULT_MATCH_WEIGHTS };
      for (const key of MATCH_WEIGHT_KEYS) {
        const value = Number(body.matchWeights[key] ?? weights[key]);
        if (!Number.isFinite(value) || value < 0 || value > 100) {
          throw new BadRequestException({ code: 'VALIDATION_ERROR', message: `匹配权重 ${key} 必须为 0-100` });
        }
        weights[key] = value;
      }
      await this.settings.set(SETTING_KEYS.matchWeights, weights, userId);
      weightsChanged = true;
    }
    if (body.maskPolicy !== undefined) await this.settings.set(SETTING_KEYS.maskPolicy, body.maskPolicy, userId);
    if (body.notificationChannelNote !== undefined) {
      await this.settings.set(SETTING_KEYS.notificationChannelNote, body.notificationChannelNote, userId);
    }
    if (weightsChanged) await this.match.recomputeAll(body.matchWeights);
    const after = await this.settings.getAll();
    await this.audit.record({ action: 'update', module: 'settings', objectType: 'settings', objectId: 'global', before, after }, req);
    return after;
  }
}
