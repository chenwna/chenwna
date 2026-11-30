import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, RotateCcw, XCircle } from 'lucide-react';
import { http, qs } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime, fmtMoney, relativeHours } from '@/lib/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface ApprovalItem {
  id: string;
  offer_no: string;
  salary: number;
  salary_period: string;
  start_date: string;
  expires_at: string;
  approval_status: string;
  offer_status: string;
  created_at: string;
  approved_at: string | null;
  candidate_name: string;
  job_title: string;
  company_name: string;
  application_no: string;
  submitter_name: string | null;
  waiting_hours: number;
}

interface ApprovalDetail extends ApprovalItem {
  conditions?: string;
  remark?: string;
  logs: { id: string; action: string; operator_name: string; comment: string; created_at: string }[];
}

const ACTION_LABELS: Record<string, string> = {
  create: '创建草稿', submit: '提交审批', approve: '审批通过', reject: '驳回', return: '退回修改',
  send: '发送 Offer', accept: '候选人接受', decline: '候选人放弃', expire: '自动过期', cancel: '取消', archive: '归档',
};

export default function Approvals() {
  const [tab, setTab] = useState<'pending' | 'handled'>('pending');
  const [rows, setRows] = useState<ApprovalItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<ApprovalDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get(`/admin/approvals?${qs({ tab, page, pageSize: 10 })}`);
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载审批列表失败'));
    } finally {
      setLoading(false);
    }
  }, [tab, page]);

  useEffect(() => { void load(); }, [load]);

  const openDetail = async (item: ApprovalItem) => {
    setDetailLoading(true);
    setComment('');
    try {
      const res = await http.get<ApprovalDetail>(`/admin/approvals/${item.id}`);
      setDetail(res.data);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载审批详情失败'));
    } finally {
      setDetailLoading(false);
    }
  };

  const approve = async (type: 'approve' | 'reject' | 'return') => {
    if (!detail) return;
    if (type !== 'approve' && !comment.trim()) { toast.error('请填写审批意见'); return; }
    setBusy(true);
    try {
      await http.post(`/admin/offers/${detail.id}/${type}`, { comment: comment.trim() || undefined });
      toast.success(type === 'approve' ? '已通过' : type === 'reject' ? '已驳回' : '已退回修改');
      setDetail(null);
      setComment('');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '操作失败'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="审批中心" description="待我审批与已处理 Offer；通过、驳回或退回修改都会记录审批历史。" />

      <div className="flex gap-1 border-b border-border pb-1">
        {[{ value: 'pending', label: '待我审批' }, { value: 'handled', label: '已处理' }].map((item) => (
          <button
            key={item.value}
            className={`rounded-md px-3 py-1.5 text-xs ${tab === item.value ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-slate-100'}`}
            onClick={() => { setTab(item.value as 'pending' | 'handled'); setPage(1); }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? <LoadingBlock /> : rows.length === 0 ? (
        <EmptyState title={tab === 'pending' ? '没有待审批 Offer' : '暂无已处理记录'} />
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            {rows.map((item) => (
              <Card key={item.id} className="cursor-pointer border-border/80 shadow-none transition-colors hover:bg-slate-50" onClick={() => void openDetail(item)}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">{item.candidate_name} · {item.job_title}</div>
                      <div className="text-[11px] text-muted-foreground">{item.company_name} · {item.application_no}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold tabular-nums">{fmtMoney(item.salary)}</div>
                      <div className="text-[11px] text-muted-foreground">{item.salary_period}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[11px] text-muted-foreground">
                    <span>入职：{fmtDate(item.start_date)}</span>
                    <span>提交人：{item.submitter_name || '-'}</span>
                    <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />已等待 {relativeHours(item.waiting_hours)}</span>
                    <span>提交：{fmtDateTime(item.created_at)}</span>
                  </div>
                  <div className="flex justify-end gap-1 pt-1">
                    <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); void openDetail(item); }}>查看详情</Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <Pagination page={page} pageSize={10} total={total} onChange={setPage} />
        </>
      )}

      <Dialog open={Boolean(detail) || detailLoading} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Offer 审批详情</DialogTitle></DialogHeader>
          {detail ? (
            <div className="space-y-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{detail.candidate_name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{detail.offer_no}</span>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{detail.company_name} · {detail.job_title}</div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <div>薪资：<span className="font-medium">{fmtMoney(detail.salary)} {detail.salary_period}</span></div>
                  <div>入职：<span className="font-medium">{fmtDate(detail.start_date)}</span></div>
                  <div>有效期至：{fmtDateTime(detail.expires_at)}</div>
                  <div>提交人：{detail.submitter_name || '-'}</div>
                </div>
                {detail.conditions ? <div className="mt-2 text-xs text-muted-foreground">附加条件：{detail.conditions}</div> : null}
                {detail.remark ? <div className="mt-1 text-xs text-muted-foreground">备注：{detail.remark}</div> : null}
              </div>

              <div>
                <div className="mb-1 text-xs font-medium text-muted-foreground">审批历史</div>
                <div className="space-y-2">
                  {detail.logs.map((log) => (
                    <div key={log.id} className="rounded-lg border border-border px-2.5 py-2 text-xs">
                      <div className="flex justify-between"><span className="font-medium">{ACTION_LABELS[log.action] || log.action}</span><span className="text-muted-foreground">{fmtDateTime(log.created_at)}</span></div>
                      <div className="text-muted-foreground">{log.operator_name} {log.comment ? `· ${log.comment}` : ''}</div>
                    </div>
                  ))}
                </div>
              </div>

              {detail.approval_status === 'pending_approval' ? (
                <div className="space-y-2">
                  <Textarea rows={3} placeholder="审批意见（驳回/退回必填）" value={comment} onChange={(e) => setComment(e.target.value)} />
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Button disabled={busy} onClick={() => void approve('approve')}><CheckCircle2 className="mr-1 h-4 w-4" />通过</Button>
                    <Button variant="destructive" disabled={busy} onClick={() => void approve('reject')}><XCircle className="mr-1 h-4 w-4" />驳回</Button>
                    <Button variant="outline" disabled={busy} onClick={() => void approve('return')}><RotateCcw className="mr-1 h-4 w-4" />退回修改</Button>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">该 Offer 已完成审批。</div>
              )}
            </div>
          ) : <LoadingBlock />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetail(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
