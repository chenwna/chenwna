import { Controller, Get } from '@nestjs/common';
import { MysqlService } from '../../database/mysql.service';

@Controller('api/health')
export class HealthController {
  constructor(private readonly db: MysqlService) {}

  @Get()
  health() {
    return { ok: true, time: new Date().toISOString(), uptime: Math.round(process.uptime()) };
  }

  @Get('db')
  async dbHealth() {
    const started = Date.now();
    const result = await this.db.ping();
    return {
      ok: result.ok,
      configured: this.db.isConfigured(),
      database: process.env.MYSQL_DATABASE || null,
      latency_ms: Date.now() - started,
      error: result.error || null,
      time: new Date().toISOString(),
    };
  }
}
