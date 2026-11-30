import { Controller, Get, Module } from '@nestjs/common';
import { MysqlService } from '../../database/mysql.service';

@Controller('api/health')
export class HealthController {
  constructor(private readonly db: MysqlService) {}

  @Get()
  health() {
    return {
      ok: true,
      time: new Date().toISOString(),
      authMode: process.env.AUTH_MODE === 'platform' ? 'platform' : 'local',
      storage: process.env.STORAGE_DRIVER === 'platform' ? 'platform' : 'local',
    };
  }

  @Get('db')
  async dbHealth() {
    const ping = await this.db.ping();
    if (!ping.ok) {
      return { ok: false, error: ping.error, configured: this.db.isConfigured() };
    }
    const tables = await this.db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()`,
    );
    const expected = [
      'companies', 'job_categories', 'jobs', 'skills', 'job_skills', 'apply_links',
      'candidates', 'applications', 'resumes', 'application_status_logs', 'interviews',
      'offers', 'offer_logs', 'notification_templates', 'notifications',
      'app_users', 'roles', 'permissions', 'role_permissions', 'user_roles',
      'audit_logs', 'privacy_requests', 'data_exports', 'settings',
    ];
    const present = new Set(tables.map((t) => String(t.table_name).toLowerCase()));
    return {
      ok: true,
      configured: true,
      tablesCount: expected.filter((t) => present.has(t)).length,
      expectedTables: expected.length,
      missingTables: expected.filter((t) => !present.has(t)),
      database: process.env.MYSQL_DATABASE,
      serverTime: new Date().toISOString(),
    };
  }
}

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
