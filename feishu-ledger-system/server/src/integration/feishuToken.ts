import { config } from '../config';

let cached:
  | { token: string; expiresAt: number }
  | null = null;

export function isFeishuConfigured(): boolean {
  return Boolean(config.feishuAppId && config.feishuAppSecret);
}

export async function getTenantAccessToken(): Promise<string> {
  if (!isFeishuConfigured()) {
    throw new Error('FEISHU_NOT_CONFIGURED');
  }
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const res = await fetch(
    'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        app_id: config.feishuAppId,
        app_secret: config.feishuAppSecret,
      }),
    },
  );
  const body = (await res.json()) as {
    code: number;
    msg: string;
    tenant_access_token?: string;
    expire?: number;
  };
  if (body.code !== 0 || !body.tenant_access_token) {
    throw new Error(`获取 tenant_access_token 失败: ${body.msg}`);
  }

  cached = {
    token: body.tenant_access_token,
    expiresAt: Date.now() + (body.expire ?? 7200) * 1000,
  };
  return cached.token;
}
