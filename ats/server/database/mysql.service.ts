import { Injectable, Logger, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { createPool, Pool, ResultSetHeader } from 'mysql2/promise';

export interface TxConnection {
  execute(sql: string, params?: any[]): Promise<[any, any]>;
  query(sql: string, params?: any[]): Promise<[any, any]>;
}

/**
 * 外部 MySQL 连接池。
 * 未配置 MYSQL_HOST 时应用仍可启动，健康检查接口会明确返回未配置，避免本地无库时整站起不来。
 */
@Injectable()
export class MysqlService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MysqlService.name);
  private pool: Pool | null = null;
  private lastError: string | null = null;

  async onModuleInit() {
    const host = process.env.MYSQL_HOST;
    if (!host) {
      this.logger.warn('未配置 MYSQL_HOST，数据库相关接口将返回 503');
      return;
    }
    this.pool = createPool({
      host,
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD,
      database: process.env.MYSQL_DATABASE,
      connectionLimit: Number(process.env.MYSQL_POOL_SIZE || 10),
      charset: 'utf8mb4',
      timezone: 'Z',
      dateStrings: false,
      decimalNumbers: true,
      multipleStatements: false,
      ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    });
    try {
      await this.pool.query('SELECT 1');
      this.lastError = null;
      this.logger.log(`MySQL 已连接：${host}:${process.env.MYSQL_PORT || 3306}/${process.env.MYSQL_DATABASE || ''}`);
    } catch (error) {
      this.lastError = (error as Error).message;
      this.logger.error(`MySQL 连接失败：${this.lastError}`);
    }
  }

  async onModuleDestroy() {
    await this.pool?.end().catch(() => undefined);
  }

  isConfigured() {
    return Boolean(process.env.MYSQL_HOST);
  }

  getLastError() {
    return this.lastError;
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new ServiceUnavailableException('数据库未配置，请设置 MYSQL_HOST 等环境变量');
    }
    return this.pool;
  }

  async query<T = any>(
    sql: string,
    params?: any[],
  ): Promise<T[]> {
    try {
      const [rows] = await this.getPool().query(sql, params);
      this.lastError = null;
      return rows as T[];
    } catch (error) {
      this.lastError = (error as Error).message;
      throw error;
    }
  }

  async queryOne<T = any>(
    sql: string,
    params?: any[],
  ): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params?: any[]): Promise<ResultSetHeader> {
    try {
      const [result] = await this.getPool().execute(sql, params);
      this.lastError = null;
      return result as ResultSetHeader;
    } catch (error) {
      this.lastError = (error as Error).message;
      throw error;
    }
  }

  async transaction<T>(fn: (conn: TxConnection) => Promise<T>): Promise<T> {
    const conn = await this.getPool().getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn as unknown as TxConnection);
      await conn.commit();
      return result;
    } catch (error) {
      await conn.rollback().catch(() => undefined);
      throw error;
    } finally {
      conn.release();
    }
  }

  async ping(): Promise<{ ok: boolean; error?: string }> {
    if (!this.pool) {
      return { ok: false, error: 'MYSQL_HOST 未配置' };
    }
    try {
      await this.pool.query('SELECT 1');
      this.lastError = null;
      return { ok: true };
    } catch (error) {
      this.lastError = (error as Error).message;
      return { ok: false, error: this.lastError };
    }
  }
}
