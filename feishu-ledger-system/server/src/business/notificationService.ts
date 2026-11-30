import { config } from '../config';
import { notificationRepo } from '../data/notificationRepo';
import { sendFeishuCard } from '../integration/feishuIm';
import type { CurrentUser } from '../permission/roles';

const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  pending: '待审批',
  approved: '已审批',
  rejected: '已驳回',
  voided: '已作废',
};

function detailUrl(ledgerId: string) {
  return `${config.appBaseUrl}/ledgers/${ledgerId}`;
}

async function send(
  ledger: Record<string, any>,
  recipientId: string,
  template: string,
  card: unknown,
) {
  const logId = await notificationRepo.create(ledger.id, recipientId, template);
  try {
    await sendFeishuCard(recipientId, card);
    await notificationRepo.markSent(logId);
  } catch (err: any) {
    await notificationRepo.markFailed(logId, String(err?.message ?? err));
  }
}

export const notificationService = {
  async notifyPending(
    ledger: Record<string, any>,
    approver: { openId: string; name: string },
  ) {
    const card = {
      config: { wide_screen_mode: true },
      header: {
        template: 'blue',
        title: { tag: 'plain_text', content: '有一条台账待你审批' },
      },
      elements: [
        {
          tag: 'div',
          fields: [
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**台账编号**\n${ledger.ledger_no}`,
              },
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**金额**\n¥${Number(ledger.amount).toLocaleString('zh-CN')}`,
              },
            },
            {
              is_short: true,
              text: { tag: 'lark_md', content: '**状态**\n待审批' },
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**经办人**\n${ledger.handler_name ?? ''}`,
              },
            },
          ],
        },
        {
          tag: 'action',
          actions: [
            {
              tag: 'button',
              text: { tag: 'plain_text', content: '去审批' },
              type: 'primary',
              url: detailUrl(ledger.id),
            },
          ],
        },
      ],
    };
    await send(ledger, approver.openId, 'approval_pending', card);
  },

  async notifyResult(
    ledger: Record<string, any>,
    result: 'approved' | 'rejected' | 'voided',
    comment?: string | null,
    operator?: CurrentUser,
  ) {
    const titleMap = {
      approved: '台账审批已通过',
      rejected: '台账审批被驳回',
      voided: '台账已作废',
    };
    const card = {
      config: { wide_screen_mode: true },
      header: {
        template: result === 'approved' ? 'green' : 'red',
        title: { tag: 'plain_text', content: titleMap[result] },
      },
      elements: [
        {
          tag: 'div',
          fields: [
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**台账编号**\n${ledger.ledger_no}`,
              },
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**金额**\n¥${Number(ledger.amount).toLocaleString('zh-CN')}`,
              },
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**审批结果**\n${STATUS_LABEL[result]}`,
              },
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**操作人**\n${operator?.name ?? ''}`,
              },
            },
            {
              is_short: false,
              text: {
                tag: 'lark_md',
                content: `**审批意见**\n${comment || '无'}`,
              },
            },
          ],
        },
        {
          tag: 'action',
          actions: [
            {
              tag: 'button',
              text: { tag: 'plain_text', content: '查看详情' },
              type: 'primary',
              url: detailUrl(ledger.id),
            },
          ],
        },
      ],
    };
    await send(ledger, ledger.handler_id, 'approval_result', card);
  },
};
