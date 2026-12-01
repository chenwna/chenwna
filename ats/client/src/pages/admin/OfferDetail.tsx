import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock3,
  Send,
  ThumbsDown,
  ThumbsUp,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { LoadingBlock } from '@/components/common/EmptyState';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  OFFER_APPROVAL_STATUS_LABELS,
  OFFER_FLOW_STATUS_LABELS,
  type OfferApprovalStatus,
  type OfferFlowStatus,
} from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const normalize = (raw: any) => {
  const offer: AnyRecord = raw?.offer ?? raw?.data?.offer ?? raw?.data ?? raw ?? {};
  return {
    offer,
    logs: raw?.logs ?? raw?.offerLogs ?? offer?.logs ?? [],
    application: raw?.application ?? offer?.application ?? {},
    candidate: raw?.candidate ?? offer?.candidate ?? {},
    job: raw?.job ?? offer?.job ?? {},
    company: raw?.company ?? offer?.company ?? {},
  };
};

const ACTION_LABELS: Record<string, string> = {
  create: '创建 Offer',
  submit: '提交审批',
  approve: '审批通过',
  reject: '审批驳回',
  return: '退回修改',
  send: '发送 Offer',
  cancel: '取消 Offer',
  archive: '归档',
  expire: '过期',
  confirm: '候选人确认',
  decline: '候选人放弃',
  confirm_onboard: '确认入职',
};

const statusVariant = (status?: string) => {
  if (['cancelled', 'expired', 'rejected', 'candidate_declined'].includes(status ?? '')) return 'destructive' as const;
  if (['approved', 'sent', 'candidate_confirmed', 'hired'].includes(status ?? '')) return 'default' as const;
  if (status === 'pending_approval') return 'secondary' as const;
  return 'outline' as const;
};

export default function OfferDetail() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ReturnType<typeof normalize> | null>(null);
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    salary: '',
    salaryPeriod: '元/月',
    startDate: '',
    validDays: '7',
    conditions: '',
    remark: '',
  });
  const [approvalAction, setApprovalAction] = useState<'approve' | 'reject' | 'return' | null>(null);
  const [approvalComment, setApprovalComment] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await http.get(`/admin/offers/${id}`);
      setData(normalize(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Offer 详情加载失败'));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const offer = data?.offer ?? {};
  const logs: AnyRecord[] = Array.isArray(data?.logs) ? data?.logs : [];
  const application = data?.application ?? {};
  const candidate = data?.candidate ?? offer?.candidate ?? {};
  const job = data?.job ?? offer?.job ?? {};
  const company = data?.company ?? offer?.company ?? {};

  const flow = (offer.offerStatus ?? offer.offer_status ?? offer.approvalStatus ?? 'draft') as OfferFlowStatus;
  const approval = (offer.approvalStatus ?? offer.approval_status ?? 'draft') as OfferApprovalStatus;

  useEffect(() => {
    if (!data) return;
    setEditForm({
      salary: String(offer.salary ?? ''),
      salaryPeriod: offer.salaryPeriod ?? offer.salary_period ?? '元/月',
      startDate: (offer.startDate ?? offer.start_date ?? '').slice(0, 10),
      validDays: String(offer.validDays ?? offer.valid_days ?? 7),
      conditions: offer.conditions ?? '',
      remark: offer.remark ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const countdown = useMemo(() => {
    const expiresAt = new Date(offer.expiresAt ?? offer.expires_at ?? '').getTime();
    if (Number.isNaN(expiresAt)) return null;
    const diff = expiresAt - now;
    if (diff <= 0) return { expired: true, text: '已过期' };
    const days = Math.floor(diff / 86_400_000);
    const hours = Math.floor((diff % 86_400_000) / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    return { expired: false, text: `${days > 0 ? `${days} 天 ` : ''}${hours} 小时 ${minutes} 分` };
  }, [offer.expiresAt, offer.expires_at, now]);

  const editable = ['draft', 'rejected'].includes(flow);

  const runAction = async (action: 'submit' | 'send' | 'cancel' | 'archive' | 'confirm-onboard', confirmText: string) => {
    if (!window.confirm(confirmText)) return;
    setSaving(true);
    try {
      await http.post(`/admin/offers/${id}/${action}`);
      toast.success('操作成功');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '操作失败'));
    } finally {
      setSaving(false);
    }
  };

  const saveDraft = async () => {
    setSaving(true);
    try {
      await http.patch(`/admin/offers/${id}`, {
        salary: Number(editForm.salary),
        salaryPeriod: editForm.salaryPeriod,
        startDate: editForm.startDate,
        validDays: Number(editForm.validDays) || 7,
        conditions: editForm.conditions || undefined,
        remark: editForm.remark || undefined,
      });
      toast.success('Offer 草稿已保存');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const submitApproval = async () => {
    if (!approvalAction) return;
    setSaving(true);
    try {
      await http.post(`/admin/offers/${id}/${approvalAction}`, {
        comment: approvalComment || undefined,
      });
      toast.success('审批操作已完成');
      setApprovalAction(null);
      setApprovalComment('');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '审批失败'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Offer 详情" />
        <LoadingBlock />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Offer 详情" />
        <EmptyState
          title="未找到 Offer"
          description="Offer 可能已被删除或当前账号无权限查看"
          action={<Button variant="outline" asChild><Link to="/admin/offers">返回 Offer 列表</Link></Button>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Offer 详情 · ${offer.offerNo ?? offer.offer_no ?? ''}`}
        description={`${candidate.name ?? candidate.candidateName ?? '候选人'} · ${job.title ?? job.jobTitle ?? '职位'}${company.name ? ` · ${company.name}` : ''}`}
        actions={
          <Button variant="ghost" asChild>
            <Link to="/admin/offers"><ArrowLeft className="size-4" /> 返回列表</Link>
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Offer 信息</CardTitle>
              <div className="flex items-center gap-2">
                <Badge variant="outline">{OFFER_APPROVAL_STATUS_LABELS[approval] ?? approval}</Badge>
                <Badge variant={statusVariant(flow)}>{OFFER_FLOW_STATUS_LABELS[flow] ?? flow}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Info label="Offer 编号" value={offer.offerNo ?? offer.offer_no} />
                <Info label="候选人" value={candidate.name ?? candidate.candidateName ?? offer.candidateName} />
                <Info label="应聘职位" value={job.title ?? job.jobTitle ?? offer.jobTitle} />
                <Info label="所属公司" value={company.name ?? offer.companyName} />
                <Info label="入职日期" value={fmtDate(offer.startDate ?? offer.start_date)} />
                <Info label="创建时间" value={fmtDateTime(offer.createdAt ?? offer.created_at)} />
                <Info label="发送时间" value={offer.sentAt ? fmtDateTime(offer.sentAt) : undefined} />
                <Info label="确认时间" value={offer.respondedAt ? fmtDateTime(offer.respondedAt) : undefined} />
                <Info label="审批人" value={offer.approverName ?? offer.approverId} />
              </div>
              <Separator />
              <div className="grid gap-4 sm:grid-cols-2">
                <Info
                  label="薪资"
                  value={
                    <span className="text-lg font-semibold text-primary">
                      {fmtMoney(offer.salary)}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">{offer.salaryPeriod ?? '元/月'}</span>
                    </span>
                  }
                />
                <Info
                  label="有效期"
                  value={
                    <span className="flex items-center gap-1.5">
                      {offer.validDays ? `${offer.validDays} 天` : '—'}
                      {offer.expiresAt && (
                        <Badge variant={countdown?.expired ? 'destructive' : 'secondary'} className="gap-1">
                          <Clock3 className="size-3" />
                          {countdown?.text}
                        </Badge>
                      )}
                    </span>
                  }
                />
              </div>
              {offer.conditions && (
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">录用条件</p>
                  <p className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">{offer.conditions}</p>
                </div>
              )}
              {offer.remark && (
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">备注</p>
                  <p className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">{offer.remark}</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">草稿编辑</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <fieldset disabled={!editable || !can('offer.manage')} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>薪资</Label>
                  <Input type="number" value={editForm.salary} onChange={(event) => setEditForm((prev) => ({ ...prev, salary: event.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label>薪资周期</Label>
                  <Select value={editForm.salaryPeriod} onValueChange={(value) => setEditForm((prev) => ({ ...prev, salaryPeriod: value }))}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="元/月">元/月</SelectItem>
                      <SelectItem value="元/年">元/年</SelectItem>
                      <SelectItem value="元/日">元/日</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>入职日期</Label>
                  <Input type="date" value={editForm.startDate} onChange={(event) => setEditForm((prev) => ({ ...prev, startDate: event.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label>有效期（天）</Label>
                  <Input type="number" min={1} value={editForm.validDays} onChange={(event) => setEditForm((prev) => ({ ...prev, validDays: event.target.value }))} />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>录用条件</Label>
                  <Textarea value={editForm.conditions} onChange={(event) => setEditForm((prev) => ({ ...prev, conditions: event.target.value }))} />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>备注</Label>
                  <Textarea value={editForm.remark} onChange={(event) => setEditForm((prev) => ({ ...prev, remark: event.target.value }))} />
                </div>
              </fieldset>
              {editable ? (
                <Button onClick={() => void saveDraft()} disabled={saving || !can('offer.manage')}>
                  {saving ? '保存中…' : '保存修改'}
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">当前状态不可编辑草稿内容。</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">操作日志</CardTitle>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <EmptyState title="暂无日志" description="Offer 操作记录会展示在这里" />
              ) : (
                <ol className="relative space-y-5 border-l border-border pl-5">
                  {logs.map((log, index) => (
                    <li key={log.id ?? index} className="relative">
                      <span className="absolute -left-[26px] top-1.5 size-2.5 rounded-full border-2 border-background bg-primary" />
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">{ACTION_LABELS[log.action] ?? log.action ?? '-'}</span>
                        <span className="text-xs text-muted-foreground">{fmtDateTime(log.createdAt ?? log.created_at)}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {log.operatorName ?? log.operator_name ?? '系统'}
                        {log.operatorRole ? ` · ${log.operatorRole}` : ''}
                        {log.comment ? ` · ${log.comment}` : ''}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">操作</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {can('offer.manage') && ['draft', 'rejected'].includes(flow) && (
                <Button className="w-full" disabled={saving} onClick={() => void runAction('submit', '确认提交 Offer 进入审批流程？')}>
                  <Send className="size-4" /> 提交审批
                </Button>
              )}
              {can('offer.approve') && flow === 'pending_approval' && (
                <div className="grid grid-cols-3 gap-2">
                  <Button size="sm" disabled={saving} onClick={() => setApprovalAction('approve')}>
                    <ThumbsUp className="size-4" /> 通过
                  </Button>
                  <Button size="sm" variant="outline" disabled={saving} onClick={() => setApprovalAction('reject')}>
                    <ThumbsDown className="size-4" /> 驳回
                  </Button>
                  <Button size="sm" variant="ghost" disabled={saving} onClick={() => setApprovalAction('return')}>
                    <Undo2 className="size-4" /> 退回
                  </Button>
                </div>
              )}
              {can('offer.manage') && flow === 'approved' && (
                <Button className="w-full" disabled={saving} onClick={() => void runAction('send', '确认向候选人发送 Offer 邮件？')}>
                  <Send className="size-4" /> 发送 Offer
                </Button>
              )}
              {can('offer.manage') && flow === 'sent' && (
                <Button className="w-full" disabled={saving} onClick={() => void runAction('confirm-onboard', '确认该候选人已入职？该操作将标记为已录用。')}>
                  <CheckCircle2 className="size-4" /> 确认入职
                </Button>
              )}
              {can('offer.manage') && !['archived', 'cancelled'].includes(flow) && (
                <Button variant="outline" className="w-full" disabled={saving} onClick={() => void runAction('cancel', '确认取消该 Offer？')}>
                  <Ban className="size-4" /> 取消 Offer
                </Button>
              )}
              {can('offer.manage') && ['cancelled', 'expired'].includes(flow) && (
                <Button variant="outline" className="w-full" disabled={saving} onClick={() => void runAction('archive', '确认归档该 Offer？')}>
                  <Archive className="size-4" /> 归档
                </Button>
              )}
              {!can('offer.manage') && !can('offer.approve') && (
                <p className="text-xs text-muted-foreground">当前账号无 Offer 操作权限。</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">关联信息</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">投递编号</span>
                {application.id || offer.applicationId ? (
                  <Link className="font-mono text-xs text-primary hover:underline" to={`/admin/applications/${application.id ?? offer.applicationId}`}>
                    {application.applicationNo ?? offer.applicationNo ?? offer.applicationId}
                  </Link>
                ) : <span>—</span>}
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">候选人邮箱</span>
                <span className="break-all">{candidate.email ?? '—'}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">候选人电话</span>
                <span>{candidate.phone ?? '—'}</span>
              </div>
              <Separator />
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Offer 状态</span>
                <Badge variant={statusVariant(flow)}>{OFFER_FLOW_STATUS_LABELS[flow] ?? flow}</Badge>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">审批状态</span>
                <Badge variant="outline">{OFFER_APPROVAL_STATUS_LABELS[approval] ?? approval}</Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={Boolean(approvalAction)} onOpenChange={(open) => !open && setApprovalAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {approvalAction === 'approve' ? '审批通过' : approvalAction === 'reject' ? '审批驳回' : '退回修改'}
            </DialogTitle>
            <DialogDescription>请填写审批意见，操作将记录到 Offer 日志。</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>审批意见</Label>
            <Textarea value={approvalComment} onChange={(event) => setApprovalComment(event.target.value)} placeholder="审批意见（可选）" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setApprovalAction(null)}>取消</Button>
            <Button onClick={() => void submitApproval()} disabled={saving}>{saving ? '提交中…' : '确认'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm font-medium break-all">{value || '—'}</div>
    </div>
  );
}
