import { Global, Module } from '@nestjs/common';
import { MysqlService } from '../database/mysql.service';
import { AuthzService } from './auth/authz.service';
import { AuditService } from './services/audit.service';
import { SettingsService } from './services/settings.service';
import { NotificationService } from './services/notification.service';
import { StorageService } from './services/storage.service';
import { MatchScoreService } from './services/match-score.service';

@Global()
@Module({
  providers: [
    MysqlService,
    AuthzService,
    AuditService,
    SettingsService,
    NotificationService,
    StorageService,
    MatchScoreService,
  ],
  exports: [
    MysqlService,
    AuthzService,
    AuditService,
    SettingsService,
    NotificationService,
    StorageService,
    MatchScoreService,
  ],
})
export class CommonModule {}
