import { getTenantAccessToken, isFeishuConfigured } from './feishuToken';

export async function sendFeishuCard(
  receiveId: string,
  card: unknown,
): Promise<{ simulated: boolean }> {
  if (!isFeishuConfigured()) {
    console.log(
      `[feishuIm] 未配置飞书应用，模拟发送消息给 ${receiveId}:`,
      JSON.stringify(card).slice(0, 200),
    );
    return { simulated: true };
  }

  const token = await getTenantAccessToken();
  const res = await fetch(
    'https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        receive_id: receiveId,
        msg_type: 'interactive',
        content: JSON.stringify(card),
      }),
    },
  );
  const body = (await res.json()) as { code: number; msg: string };
  if (body.code !== 0) {
    throw new Error(`发送飞书消息失败: ${body.msg}`);
  }
  return { simulated: false };
}
