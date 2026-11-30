import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Edit3,
  Send,
  CheckCircle2,
  XCircle,
  Ban,
  Trash2,
  Paperclip,
  History,
  FileCheck2,
  BellRing,
} from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { apiRequest, formatMoney, formatDateTime } from '../lib/api';

const ACTION_LABEL = {
  submit: '提交审批',
  approve: '审批批准',
  reject: '审批驳回',
  void: '台账作废',
};

const CHANGE_TYPE_LABEL = {
  create: '创建台账',
  update: '修改字段',
  submit: '发起审批',
  approve: '审批通过',
  reject: '审批驳回',
  void: '关闭作废',
};

export default function LedgerDetailPage({
  ledgerId,
  onBack,
  onEditRecord,
  onToast,
  onDataChanged,
}) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reviewComment, setReviewComment] = useState('');
  const [acting, setActing] = useState(false);
  const [lastNotificationCard, setLastNotificationCard] = useState(null);

  const loadDetail = useCallback(async () => {
    if (!ledgerId) return;
    setLoading(true);
    try {
      const res = await apiRequest(`/ledgers/${ledgerId}`);
      setDetail(res.data);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [ledgerId, onToast]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-10 text-center text-[#8F959E]">
        正在加载台账详情与审计轨迹...
      </div>
    );
  }

  if (!detail?.record) {
    return (
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-10 text-center space-y-3">
        <div className="text-[#646A73]">未找到该台账或您无权查看</div>
        <button onClick={onBack} className="text-sm text-[#3370FF] hover:underline">
          返回上一页
        </button>
      </div>
    );
  }

  const { record, approvals, history, permissions } = detail;

  const handleSubmit = async () => {
    setActing(true);
    try {
      const res = await apiRequest(`/ledgers/${record.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ comment: '详情页提交审批' }),
      });
      onToast(res.message, 'success');
      loadDetail();
      onDataChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setActing(false);
    }
  };

  const handleReview = async (action) => {
    if (action === 'reject' && !reviewComment.trim()) {
      return onToast('驳回时请填写具体驳回意见', 'error');
    }
    setActing(true);
    try {
      const res = await apiRequest(`/ledgers/${record.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          comment: reviewComment.trim(),
        }),
      });
      onToast(res.message, 'success');
      if (res.data?.notification?.card) {
        setLastNotificationCard(res.data.notification);
      }
      setReviewComment('');
      loadDetail();
      onDataChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setActing(false);
    }
  };

  const handleVoid = async () => {
    if (!window.confirm(`确认将台账「${record.ledger_no}」作废关闭吗？`)) return;
    setActing(true);
    try {
      const res = await apiRequest(`/ledgers/${record.id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: '详情页手动关闭作废' }),
      });
      onToast(res.message, 'success');
      loadDetail();
      onDataChanged?.();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setActing(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`确认永久删除已作废台账「${record.ledger_no}」吗？`)) return;
    setActing(true);
    try {
      const res = await apiRequest(`/ledgers/${record.id}`, { method: 'DELETE' });
      onToast(res.message, 'success');
      onDataChanged?.();
      onBack();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* 顶部栏 */}
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            onClick={onBack}
            className="mt-0.5 p-1.5 rounded-lg border border-[#DEE0E3] hover:bg-[#F5F6F7] text-[#646A73]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-bold text-[#1F2329] font-mono">{record.ledger_no}</h2>
              <StatusBadge status={record.status} />
              <span className="text-xs px-2 py-0.5 rounded bg-[#F2F3F5] text-[#646A73]">
                {record.category_name}
              </span>
            </div>
            <p className="text-xs text-[#8F959E] mt-1">
              创建：{record.creator_name}（{formatDateTime(record._created_at)}） ｜ 最后修改：{record.updater_name}（{formatDateTime(record._updated_at)}）
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {permissions.can_edit && (
            <button
              onClick={() => onEditRecord(record)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm border border-[#DEE0E3] rounded-lg hover:bg-[#F5F6F7] text-[#1F2329]"
            >
              <Edit3 className="w-4 h-4 text-[#3370FF]" />
              编辑
            </button>
          )}
          {permissions.can_submit && (
            <button
              disabled={acting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm bg-[#3370FF] hover:bg-[#245BDB] text-white rounded-lg font-medium"
            >
              <Send className="w-4 h-4" />
              提交审批
            </button>
          )}
          {permissions.can_void && (
            <button
              disabled={acting}
              onClick={handleVoid}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-[#DEE0E3] rounded-lg text-[#646A73] hover:text-[#FF7D00]"
            >
              <Ban className="w-4 h-4" />
              作废
            </button>
          )}
          {permissions.can_delete && (
            <button
              disabled={acting}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-[#FDCDC5] bg-[#FFECE8] text-[#F53F3F] rounded-lg"
            >
              <Trash2 className="w-4 h-4" />
              彻底删除
            </button>
          )}
        </div>
      </div>

      {/* 飞书通知卡片回执预览（审批刚刚触发后展示） */}
      {lastNotificationCard && (
        <div className="bg-[#E8F3FF]/60 border border-[#BEDAFF] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#3370FF]">
            <span className="inline-flex items-center gap-1.5">
              <BellRing className="w-4 h-4" />
              飞书互动卡片通知已推送至经办人「{record.handler_name}」（回执ID：{lastNotificationCard.message_id}）
            </span>
            <button onClick={() => setLastNotificationCard(null)} className="text-[#646A73] hover:underline">
              收起预览
            </button>
          </div>
          <div className="bg-white rounded-lg border border-[#DEE0E3] p-3 text-xs text-[#1F2329] whitespace-pre-line">
            <div className="font-semibold text-sm mb-1">{lastNotificationCard.card?.header?.title?.content}</div>
            {lastNotificationCard.card?.body?.elements?.[0]?.content?.replace(/\*\*/g, '')}
          </div>
        </div>
      )}

      {/* 若当前用户具备该单审批权限，内嵌快捷审批操作栏 */}
      {permissions.can_approve && (
        <div className="bg-[#FFF7E8]/60 border border-[#FFD591] rounded-xl p-5 space-y-3">
          <div className="text-sm font-semibold text-[#1F2329]">当前单据待您审批</div>
          <textarea
            rows={2}
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder="请输入审批意见（批准可选填，驳回必填原因）..."
            className="w-full px-3 py-2 text-sm bg-white border border-[#DEE0E3] rounded-lg focus:outline-none focus:border-[#3370FF]"
          />
          <div className="flex items-center gap-3">
            <button
              disabled={acting}
              onClick={() => handleReview('approve')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#00B42A] hover:opacity-90 text-white text-sm font-medium"
            >
              <CheckCircle2 className="w-4 h-4" />
              批准通过（飞书通知经办人）
            </button>
            <button
              disabled={acting}
              onClick={() => handleReview('reject')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F53F3F] hover:opacity-90 text-white text-sm font-medium"
            >
              <XCircle className="w-4 h-4" />
              驳回修改（飞书通知经办人）
            </button>
          </div>
        </div>
      )}

      {/* 核心台账字段详情 */}
      <div className="bg-white rounded-xl border border-[#DEE0E3] p-6">
        <h3 className="text-sm font-semibold text-[#1F2329] pb-3 mb-4 border-b border-[#F2F3F5]">
          台账基础信息
        </h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-4 gap-x-6 text-sm">
          <div>
            <dt className="text-xs text-[#8F959E]">台账编号</dt>
            <dd className="mt-1 font-mono font-medium text-[#1F2329]">{record.ledger_no}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#8F959E]">台账类别</dt>
            <dd className="mt-1 font-medium text-[#1F2329]">{record.category_name}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#8F959E]">发生金额</dt>
            <dd className="mt-1 text-base font-bold text-[#3370FF]">{formatMoney(record.amount)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#8F959E]">发生日期</dt>
            <dd className="mt-1 text-[#1F2329]">{record.occur_date}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#8F959E]">经办人（飞书成员）</dt>
            <dd className="mt-1 text-[#1F2329]">{record.handler_name}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#8F959E]">所属部门</dt>
            <dd className="mt-1 text-[#1F2329]">{record.department}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#8F959E]">关联项目</dt>
            <dd className="mt-1 text-[#1F2329]">{record.project_name || '-'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#8F959E]">对方单位 / 供应商</dt>
            <dd className="mt-1 text-[#1F2329]">{record.counterparty || '-'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#8F959E]">责任审批人</dt>
            <dd className="mt-1 text-[#1F2329]">{record.current_approver_name || '-'}</dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-xs text-[#8F959E]">备注说明</dt>
            <dd className="mt-1 text-[#1F2329] bg-[#F5F6F7] rounded-lg p-3 whitespace-pre-wrap">
              {record.remark || '无备注'}
            </dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-xs text-[#8F959E] mb-1.5">附件凭据（{record.attachments?.length || 0}）</dt>
            <dd>
              {!record.attachments || record.attachments.length === 0 ? (
                <span className="text-xs text-[#8F959E]">暂无附件</span>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {record.attachments.map((att, idx) => (
                    <a
                      key={idx}
                      href={att.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DEE0E3] hover:border-[#3370FF] text-xs text-[#3370FF]"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      {att.name}
                    </a>
                  ))}
                </div>
              )}
            </dd>
          </div>
        </dl>
      </div>

      {/* 双栏：审批流转记录 + 修改变更历史（最近 >=20 条） */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 审批记录 */}
        <div className="bg-white rounded-xl border border-[#DEE0E3] p-5">
          <div className="flex items-center gap-2 pb-3 mb-4 border-b border-[#F2F3F5]">
            <FileCheck2 className="w-4 h-4 text-[#3370FF]" />
            <h3 className="text-sm font-semibold text-[#1F2329]">审批流转记录（{approvals.length}）</h3>
          </div>
          {approvals.length === 0 ? (
            <div className="text-xs text-[#8F959E] py-6 text-center">尚未发起审批</div>
          ) : (
            <div className="space-y-3">
              {approvals.map((log) => (
                <div key={log.id} className="p-3 rounded-lg bg-[#F5F6F7] text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#1F2329]">
                      {ACTION_LABEL[log.action] || log.action} · {log.operator_name}
                    </span>
                    <span className="text-[#8F959E]">{formatDateTime(log._created_at)}</span>
                  </div>
                  <div className="text-[#646A73]">意见：{log.comment || '-'}</div>
                  {log.notify_message_id && (
                    <div className="text-[11px] text-[#00B42A]">
                      飞书通知状态：已推送经办人（消息号 {log.notify_message_id}）
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 变更历史 */}
        <div className="bg-white rounded-xl border border-[#DEE0E3] p-5">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#F2F3F5]">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#3370FF]" />
              <h3 className="text-sm font-semibold text-[#1F2329]">字段变更历史（保留最近 ≥20 次）</h3>
            </div>
            <span className="text-xs text-[#8F959E]">共 {history.length} 条</span>
          </div>
          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {history.map((h) => (
              <div key={h.id} className="p-3 rounded-lg border border-[#F2F3F5] text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#1F2329]">
                    {CHANGE_TYPE_LABEL[h.change_type] || h.change_type} · {h.operator_name}
                  </span>
                  <span className="text-[#8F959E]">{formatDateTime(h._created_at)}</span>
                </div>
                {(h.changed_fields || []).length > 0 && (
                  <ul className="space-y-0.5 text-[#646A73]">
                    {h.changed_fields.map((f, i) => (
                      <li key={i}>
                        <span className="text-[#1F2329]">{f.label}</span>：
                        {f.before !== null && f.before !== '' ? `${f.before} → ` : ''}
                        <span className="text-[#3370FF] font-medium">{String(f.after)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
