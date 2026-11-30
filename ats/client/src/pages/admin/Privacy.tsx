import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Trash2 } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime } from '@/lib/format';
import { PRIVACY_REQUEST_STATUS_LABELS, PRIVACY_REQUEST_TYPE_LABELS, PrivacyRequestStatus, PrivacyRequestType } from '@shared/api.interface';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface PrivacyRow {
  id: string;
  application_id: string;
  application_no: string;
  application_status: string;
  candidate_name: string;
  job_title: string;
  company_name: string;
  type: string;
  reason: string | null;
  status: string;
  result_note: string | null;
  created_at: string;
}

export default function Privacy() {
  const [tab, setTab] = useState<'pending' | 'all'>('pending');
  const [rows, setRows] = useState<PrivacyRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [reviewTarget, setReviewTarget] = useState<PrivacyRow | null>(null);
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [note, setNote] = useState('');
  const [execTarget, setExecTarget] = useState<PrivacyRow | null>(null);
  const [method, setMethod] = useState<'delete' | 'anonymize'>('anonymize');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/privacy-requests', { params: { page, pageSize: 20, status: tab === 'pending' ? 'pending' : undefined } });
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载隐私申请失败'));
    } finally {
      setLoading(false);
    }
  }, [page, tab]);

  useEffect(() => { void load(); }, [load]);

  const review = async () => {
    if (!reviewTarget) return;
    setBusy(true);
    try {
      await http.post(`/admin/privacy-requests/${reviewTarget.id}/review`, { decision, note: note || undefined });
      toast.success(decision === 'approved' ? '已审核通过' : '已驳回');
      setReviewTarget(null);
      setNote('');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '审核失败'));
    } finally {
      setBusy(false);
    }
  };

  const execute = async () => {
    if (!execTarget) return;
    if (!reason.trim()) { toast.error('请填写执行理由'); return; }
    if (!window.confirm(`确认执行${method === 'delete' ? '删除' : '匿名化'}？该操作不可逆。`)) return;
    setBusy(true);
    try {
      const res = await http.post(`/admin/privacy-requests/${execTarget.id}/execute`, { method, reason: reason.trim() });
      toast.success(`执行完成：${res.data.anonymizedName}，简历清理 ${res.data.resumesDeleted} 份`);
      setExecTarget(null);
      setReason('');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '执行失败'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="隐私申请" description="审核通过后执行删除或匿名化；执行会清空个人资料、简历并脱敏通知，保留统计与审计。" />

      <div className="flex gap-1 border-b border-border pb-1">
        {[{ value: 'pending', label: '待处理' }, { value: 'all', label: '全部' }].map((item) => (
          <button
            key={item.value}
            className={`rounded-md px-3 py-1.5 text-xs ${tab === item.value ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-slate-100'}`}
            onClick={() => { setTab(item.value as 'pending' | 'all'); setPage(1); }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <Card className="border-border/80 shadow-none">
        <CardContent className="p-3">
          {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="暂无隐私申请" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>候选人 / 投递</TableHead>
                      <TableHead>职位 / 公司</TableHead>
                      <TableHead>类型</TableHead>
                      <TableHead>理由</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>申请时间</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="text-sm font-medium">{row.candidate_name}</div>
                          <div className="text-[11px] text-muted-foreground">{row.application_no}</div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs">{row.job_title}</div>
                          <div className="text-[11px] text-muted-foreground">{row.company_name}</div>
                        </TableCell>
                        <TableCell>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">{PRIVACY_REQUEST_TYPE_LABELS[row.type as PrivacyRequestType] || row.type}</span>
                        </TableCell>
                        <TableCell className="max-w-[220px] text-[11px] text-muted-foreground">{row.reason || '-'}</TableCell>
                        <TableCell><StatusBadge value={row.status} label={PRIVACY_REQUEST_STATUS_LABELS[row.status as PrivacyRequestStatus] || row.status} /></TableCell>
                        <TableCell className="text-xs text-muted-foreground">{fmtDateTime(row.created_at)}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            {row.status === 'pending' ? (
                              <Button size="sm" variant="outline" onClick={() => { setReviewTarget(row); setDecision('approved'); setNote(''); }}><ShieldCheck className="mr-1 h-3.5 w-3.5" />审核</Button>
                            ) : null}
                            {row.status === 'approved' ? (
                              <Button size="sm" variant="destructive" onClick={() => { setExecTarget(row); setMethod(row.type === 'delete' ? 'delete' : 'anonymize'); setReason(''); }}><Trash2 className="mr-1 h-3.5 w-3.5" />执行</Button>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pagination page={page} pageSize={20} total={total} onChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(reviewTarget)} onOpenChange={(o) => { if (!o) setReviewTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>审核隐私申请</DialogTitle></DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-3">
              <div>候选人：{reviewTarget?.candidate_name}</div>
              <div>类型：{reviewTarget ? PRIVACY_REQUEST_TYPE_LABELS[reviewTarget.type as PrivacyRequestType] : ''}</div>
              <div>理由：{reviewTarget?.reason || '-'}</div>
            </div>
            <div className="flex gap-4">
              <label className="flex items-center gap-2"><input type="radio" checked={decision === 'approved'} onChange={() => setDecision('approved')} />通过</label>
              <label className="flex items-center gap-2"><input type="radio" checked={decision === 'rejected'} onChange={() => setDecision('rejected')} />驳回</label>
            </div>
            <div><Label className="mb-1 block text-xs">审核说明</Label><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewTarget(null)}>取消</Button>
            <Button disabled={busy} onClick={() => void review()}>{busy ? '提交中...' : '提交审核'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(execTarget)} onOpenChange={(o) => { if (!o) setExecTarget(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>执行隐私处理</DialogTitle></DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-700">
              该操作不可逆：将清空姓名、手机、邮箱、地址、工作经历、技能与自我描述，删除简历文件并脱敏通知正文。
            </div>
            <div>
              <Label className="mb-1 block text-xs">处理方式</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={method} onChange={(e) => setMethod(e.target.value as 'delete' | 'anonymize')}>
                <option value="anonymize">匿名化</option>
                <option value="delete">删除</option>
              </select>
            </div>
            <div><Label className="mb-1 block text-xs">执行理由 *</Label><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExecTarget(null)}>取消</Button>
            <Button variant="destructive" disabled={busy} onClick={() => void execute()}>{busy ? '执行中...' : '确认执行'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
