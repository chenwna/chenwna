import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  Eye,
  Clock,
  BellRing,
} from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { apiRequest, formatMoney, formatDateTime } from '../lib/api';

export default function ApprovalCenterPage({
  user,
  onOpenDetail,
  onToast,
  onDataChanged,
}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [comments, setComments] = useState({});
  const [processingId, setProcessingId] = useState('');
  const [lastPush, setLastPush] = useState(null);

  const fetchPending = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/approvals/pending?page=1&page_size=50');
      setItems(res.data.items || []);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    fetchPending();
  }, [fetchPending]);

  const handleReview = async (record, action) => {
    const comment = (comments[record.id] || '').trim();
    if (action === 'reject' && !comment) {
      return onToast('驳回台账时请先输入驳回意见', 'error');
    }

    setProcessingId(record.id);
    try {
      const res = await apiRequest(`/ledgers/${record.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ action, comment }),
      });
      onToast(res.message, 'success');
      if (res.data?.notification) {
        setLastPush({
          handlerName: record.handler_name,
          ledgerNo: record.ledger_no,
          ...res.data.notification,
        });
      }
      fetchPending();
      onDataChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setProcessingId('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-5 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#1F2329]">待审批台账工作台</h2>
          <p className="text-xs text-[#646A73] mt-0.5">
            当前身份：{user.name}（{user.role === 'admin' ? '管理员可代审全部单据' : '仅展示分配给您的待审单据'}） · 审批完成后自动向经办人发送飞书消息卡片
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF7E8] text-[#FF7D00] text-xs font-semibold">
          <Clock className="w-3.5 h-3.5" />
          待处理 {items.length} 笔
        </span>
      </div>

      {lastPush && (
        <div className="bg-[#E8FFEA]/70 border border-[#AFF0B5] rounded-xl p-4 flex items-start justify-between gap-4">
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-[#00B42A] flex items-center gap-1.5">
              <BellRing className="w-4 h-4" />
              飞书消息卡片已发送给经办人「{lastPush.handlerName}」（单号：{lastPush.ledgerNo}，消息回执：{lastPush.message_id}）
            </div>
            <div className="text-[#646A73]">
              卡片标题：{lastPush.card?.header?.title?.content}
            </div>
          </div>
          <button onClick={() => setLastPush(null)} className="text-xs text-[#646A73] hover:underline shrink-0">
            关闭
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-xl border border-[#DEE0E3] p-12 text-center text-[#8F959E]">
          正在加载待审批台账...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#DEE0E3] p-14 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-[#00B42A] mx-auto" />
          <div className="text-sm font-medium text-[#1F2329]">太棒了，当前没有待审批的台账单据</div>
          <div className="text-xs text-[#8F959E]">所有提交的台账均已及时处理完毕</div>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((r) => (
            <div
              key={r.id}
              className="bg-white rounded-xl border border-[#DEE0E3] p-5 hover:border-[#3370FF]/50 transition space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#F2F3F5]">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono text-sm font-bold text-[#3370FF]">{r.ledger_no}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-[#F2F3F5] text-[#1F2329] font-medium">
                    {r.category_name}
                  </span>
                  <StatusBadge status={r.status} />
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-lg font-bold text-[#1F2329]">{formatMoney(r.amount)}</span>
                  <button
                    onClick={() => onOpenDetail(r.id)}
                    className="inline-flex items-center gap-1 text-xs text-[#3370FF] hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    完整详情
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-[#8F959E]">经办人 / 部门：</span>
                  <span className="text-[#1F2329] font-medium">{r.handler_name}（{r.department}）</span>
                </div>
                <div>
                  <span className="text-[#8F959E]">发生日期：</span>
                  <span className="text-[#1F2329]">{r.occur_date}</span>
                </div>
                <div>
                  <span className="text-[#8F959E]">关联项目：</span>
                  <span className="text-[#1F2329]">{r.project_name || '-'}</span>
                </div>
                <div>
                  <span className="text-[#8F959E]">对方单位：</span>
                  <span className="text-[#1F2329]">{r.counterparty || '-'}</span>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <span className="text-[#8F959E]">事由备注：</span>
                  <span className="text-[#1F2329]">{r.remark || '无'}</span>
                  <span className="text-[#8F959E] ml-4">提交时间：{formatDateTime(r._updated_at)}</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                <input
                  type="text"
                  value={comments[r.id] || ''}
                  onChange={(e) => setComments({ ...comments, [r.id]: e.target.value })}
                  placeholder="填写审批意见（驳回必填原因，批准选填）..."
                  className="flex-1 px-3 py-2 text-sm border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    disabled={processingId === r.id}
                    onClick={() => handleReview(r, 'approve')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#00B42A] hover:opacity-90 text-white text-xs font-medium disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    批准
                  </button>
                  <button
                    disabled={processingId === r.id}
                    onClick={() => handleReview(r, 'reject')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F53F3F] hover:opacity-90 text-white text-xs font-medium disabled:opacity-50"
                  >
                    <XCircle className="w-4 h-4" />
                    驳回
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
