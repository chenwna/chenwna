import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, Send, ShieldCheck, XCircle } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { copyText, fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';
import { StatusBadge } from '@/components/common/StatusBadge';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

interface OfferDetailData {
  id: string;
  offer_no: string;
  application_id: string;
  salary: number;
  salary_period: string;
  start_date: string;
  valid_days: number;
  expires_at: string;
  approval_status: string;
  approval_status_label: string;
  offer_status: string;
  offer_status_label: string;
  conditions: string | null;
  remark: string | null;
  created_at: string;
  sent_at: string | null;
  responded_at: string | null;
  candidate_name: string;
  candidate_email: string;
  candidate_phone: string;
  job_title: string;
  company_name: string;
  application_status: string;
  application_no: string;
  respondUrl: string;
  logs: { id: string; action: string; operator_name: string; comment: string; created_at: string }[];
}

const ACTION_LABELS: Record<string, string> = {
  create: '创建草稿', submit: '提交审批', approve: '审批通过', reject: '审批驳回', return: '退回修改',
  send: '发送 Offer', accept: '候选人接受', decline: '候选人放弃', expire: '自动过期', cancel: '取消', archive: '归档',
};

export default function OfferDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [data, setData] = useState<OfferDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ salary: '', startDate: '', validDays: '7', conditions: '', remark: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get<OfferDetailData>(`/admin/offers/${id}`);
      setData(res.data);
      setForm({
        salary: String(res.data.salary ?? ''),
        startDate: String(res.data.start_date || '').slice(0, 10),
        validDays: String(res.data.valid_days || 7),
        conditions: res.data.conditions || '',
        remark: res.data.remark || '',
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载 Offer 失败'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const countdown = useMemo(() => {
    if (!data?.expires_at) return '';
    const diff = new Date(data.expires_at).getTime() - Date.now();
    if (diff <= 0) return '已过期';
    const hours = Math.floor(diff / 3600000);
    return hours >= 24 ? `${Math.floor(hours / 24)} 天 ${hours % 24} 小时` : `${hours} 小时`;
  }, [data?.expires_at]);

  const action = async (name: string, path: string, confirmText?: string, body?: Record<string, unknown>) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      await http.post(`/admin/offers/${id}/${path}`, body || {});
      toast.success(`${name}成功`);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, `${name}失败`));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    try {
      await http.patch(`/admin/offers/${id}`, {
        salary: Number(form.salary),
        startDate: form.startDate,
        validDays: Number(form.validDays) || 7,
        conditions: form.conditions || null,
        remark: form.remark || null,
      });
      toast.success('草稿已保存');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const approval = async (type: 'approve' | 'reject' | 'return') => {
    let comment = '';
    if (type !== 'approve') {
      comment = window.prompt(type === 'reject' ? '请填写驳回意见' : '请填写退回修改意见') || '';
      if (!comment.trim()) { toast.error('意见不能为空'); return; }
    }
    setBusy(true);
    try {
      await http.post(`/admin/offers/${id}/${type}`, { comment: comment || undefined });
      toast.success('审批操作已完成');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '操作失败'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingBlock />;
  if (!data) return <LoadingBlock label="Offer 不存在" />;

  const editable = data.approval_status === 'draft';

  return (
    <div className="space-y-4">
      <Link to="/admin/offers" className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> 返回 Offer 列表
      </Link>

      <div className="flex flex-col gap-3 border-b border-border pb-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">{data.candidate_name} · {data.job_title}</h1>
            <StatusBadge value={data.approval_status} label={data.approval_status_label} />
            <StatusBadge value={data.offer_status} label={data.offer_status_label} />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{data.offer_no} · {data.company_name} · 投递 {data.application_no}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && can('offer.manage') ? (
            <>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void save()}>保存草稿</Button>
              <Button size="sm" disabled={busy} onClick={() => void action('提交审批', 'submit')}>提交审批</Button>
            </>
          ) : null}
          {data.approval_status === 'approved' && data.offer_status === 'approved' && can('offer.manage') ? (
            <Button size="sm" disabled={busy} onClick={() => void action('发送 Offer', 'send', '确认发送 Offer 给候选人？发送后将进入有效期倒计时。')}>
              <Send className="mr-1 h-4 w-4" />发送 Offer
            </Button>
          ) : null}
          {data.offer_status === 'candidate_confirmed' && can('offer.manage') ? (
            <Button size="sm" disabled={busy} onClick={() => void action('确认入职', 'confirm-onboard', '确认候选人已入职？')}>确认入职</Button>
          ) : null}
          {can('offer.manage') && !['archived', 'cancelled', 'expired', 'candidate_declined'].includes(data.offer_status) ? (
            <>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void action('取消', 'cancel', '确认取消该 Offer？')}>取消</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void action('归档', 'archive', '确认归档该 Offer？')}>归档</Button>
            </>
          ) : null}
          {can('offer.approve') && data.approval_status === 'pending_approval' ? (
            <>
              <Button size="sm" disabled={busy} onClick={() => void approval('approve')}><ShieldCheck className="mr-1 h-4 w-4" />通过</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void approval('reject')}><XCircle className="mr-1 h-4 w-4" />驳回</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void approval('return')}>退回修改</Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">Offer 信息</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="薪资金额">
                <Input type="number" value={form.salary} disabled={!editable} onChange={(e) => setForm({ ...form, salary: e.target.value })} />
              </Field>
              <Field label="薪资周期">
                <Input value={data.salary_period} disabled />
              </Field>
              <Field label="入职日期">
                <Input type="date" value={form.startDate} disabled={!editable} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
              </Field>
              <Field label="有效期（天）">
                <Input type="number" value={form.validDays} disabled={!editable} onChange={(e) => setForm({ ...form, validDays: e.target.value })} />
              </Field>
              <Field label="到期时间"><Input value={fmtDateTime(data.expires_at)} disabled /></Field>
              <Field label="剩余有效期"><Input value={countdown} disabled /></Field>
              <Field label="附加条件" className="sm:col-span-2">
                <Textarea rows={3} value={form.conditions} disabled={!editable} onChange={(e) => setForm({ ...form, conditions: e.target.value })} />
              </Field>
              <Field label="备注" className="sm:col-span-2">
                <Textarea rows={2} value={form.remark} disabled={!editable} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
              </Field>
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">审批与操作记录</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {data.logs.map((log, index) => (
                <div key={log.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <div className={`mt-1 h-2.5 w-2.5 rounded-full ${index === data.logs.length - 1 ? 'bg-primary' : 'bg-slate-300'}`} />
                    {index < data.logs.length - 1 ? <div className="w-px flex-1 bg-border" /> : null}
                  </div>
                  <div className="pb-2 text-xs">
                    <div className="font-medium">{ACTION_LABELS[log.action] || log.action}</div>
                    <div className="text-muted-foreground">{fmtDateTime(log.created_at)} · {log.operator_name || '系统'}</div>
                    {log.comment ? <div className="text-muted-foreground">{log.comment}</div> : null}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">候选人</CardTitle></CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between"><span className="text-muted-foreground">姓名</span><span>{data.candidate_name}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">邮箱</span><span>{data.candidate_email}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">手机</span><span>{data.candidate_phone}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">投递状态</span><span>{data.application_status}</span></div>
              <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => navigate(`/admin/applications/${data.application_id}`)}>查看投递详情</Button>
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">候选人确认链接</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="break-all rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-muted-foreground">{data.respondUrl}</div>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => { void copyText(data.respondUrl); toast.success('链接已复制'); }}
              >
                <Copy className="mr-1 h-3.5 w-3.5" />复制确认链接
              </Button>
              <div className="text-[11px] text-muted-foreground">已发送 {fmtDateTime(data.sent_at)} · 已响应 {fmtDateTime(data.responded_at)}</div>
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-none">
            <CardHeader className="pb-2"><CardTitle className="text-sm">关键金额</CardTitle></CardHeader>
            <CardContent className="text-xs">
              <div className="text-2xl font-semibold tabular-nums">{fmtMoney(data.salary)}</div>
              <div className="text-muted-foreground">{data.salary_period} · 入职 {fmtDate(data.start_date)}</div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label className="mb-1 block text-xs">{label}</Label>
      {children}
    </div>
  );
}
