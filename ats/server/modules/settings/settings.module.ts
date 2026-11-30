import { BadRequestException, Body, Controller, Get, Injectable, Module, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { MATCH_WEIGHT_KEYS, MatchWeights, SETTING_KEYS } from '@shared/api.interface';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { AuditService } from '../../common/services/audit.service';
import { MatchScoreService } from '../../common/services/match-score.service';
import { NotificationService } from '../../common/services/notification.service';
import { SettingsService } from '../../common/services/settings.service';

@Injectable()
export class SettingsAdminService {
  constructor(
    private readonly settings: SettingsService,
    private readonly matchScore: MatchScoreService,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  async get() {
    return {
      ...(await this.settings.getAll()),
      channels: this.notifications.getChannelStatus(),
      authMode: process.env.AUTH_MODE === 'platform' ? 'platform' : 'local',
      storageDriver: process.env.STORAGE_DRIVER === 'platform' ? 'platform' : 'local',
    };
  }

  async update(
    body: {
      offerValidDays?: number;
      matchWeights?: Partial<MatchWeights>;
      maskPolicy?: string;
      notificationChannelNote?: string;
    },
    req: Request,
  ) {
    const before = await this.settings.getAll();
    if (body.offerValidDays != null) {
      const days = Number(body.offerValidDays);
      if (!Number.isFinite(days) || days < 1 || days > 90) throw new BadRequestException('Offer 有效期需在 1-90 天');
      await this.settings.set(SETTING_KEYS.offerValidDays, days, req.authz?.platformUserId);
    }
    if (body.matchWeights) {
      const weights = { ...body.matchWeights };
      for (const key of MATCH_WEIGHT_KEYS) {
        if (weights[key] == null) continue;
        const value = Number(weights[key]);
        if (!Number.isFinite(value) || value < 0 || value > 100) {
          throw new BadRequestException('匹配权重需在 0-100 之间');
        }
        weights[key] = value;
      }
      const sum = Object.values(weights).reduce((acc, v) => acc + Number(v || 0), 0);
      if (sum <= 0) throw new BadRequestException('匹配权重不能全部为 0');
      await this.settings.set(SETTING_KEYS.matchWeights, weights, req.authz?.platformUserId);
      await this.matchScore.recomputeAll(weights as Record<string, number>);
    }
    if (body.maskPolicy !== undefined) {
      await this.settings.set(SETTING_KEYS.maskPolicy, body.maskPolicy, req.authz?.platformUserId);
    }
    if (body.notificationChannelNote !== undefined) {
      await this.settings.set(SETTING_KEYS.notificationChannelNote, body.notificationChannelNote, req.authz?.platformUserId);
    }
    const after = await this.settings.getAll();
    await this.audit.record(
      { action: 'update', module: 'settings', objectType: 'settings', objectId: 'global', before, after },
      req,
    );
    return { ok: true, settings: after };
  }
}

@Controller('api/admin/settings')
export class SettingsAdminController {
  constructor(private readonly service: SettingsAdminService) {}

  @Get()
  @RequirePermissions('settings.manage')
  get() {
    return this.service.get();
  }

  @Put()
  @RequirePermissions('settings.manage')
  update(
    @Body()
    body: {
      offerValidDays?: number;
      matchWeights?: Partial<MatchWeights>;
      maskPolicy?: string;
      notificationChannelNote?: string;
    },
    @Req() req: Request,
  ) {
    return this.service.update(body, req);
  }
}

@Module({
  controllers: [SettingsAdminController],
  providers: [SettingsAdminService],
})
export class SettingsAdminModule {}
