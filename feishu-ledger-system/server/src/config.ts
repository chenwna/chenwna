import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT ?? 3001),
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgres://ledger_app:ledger_dev@127.0.0.1:5432/ledger_dev',
  appBaseUrl: process.env.APP_BASE_URL ?? 'http://localhost:5173',
  bootstrapAdminOpenId: process.env.BOOTSTRAP_ADMIN_OPEN_ID ?? 'ou_admin',
  feishuAppId: process.env.FEISHU_APP_ID ?? '',
  feishuAppSecret: process.env.FEISHU_APP_SECRET ?? '',
  isDev: process.env.NODE_ENV !== 'production',
  timezone: 'Asia/Shanghai',
};
