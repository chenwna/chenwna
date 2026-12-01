import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, ClipboardCheck, Eye, ThumbsDown, ThumbsUp, Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingBlock } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { OFFER_APPROVAL_STATUS_LABELS, type OfferApprovalStatus } from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const normalizeDetail = (raw: any) => {
  const offer: AnyRecord = raw?.offer ?? raw?.data?.offer ?? raw?.data ?? raw ?? {};
  return {
    offer,
    candidate: raw?.candidate ?? offer?.candidate ?? {},
    job: raw?.job ?? offer?.job ?? {},
    company: raw?.company ?? offer?.company ?? {},
    application: raw?.application ?? offer?.application ?? {},
    logs: raw?.logs ?? raw?.offerLogs ?? offer?.logs ?? [],
  };
};

const offerIdOf = (item: AnyRecord) => item?.offerId ?? item?.offer_id ?? item?.offer?.id ?? item?.id;

export default function Approvals() {
  const { can } = useAuth();
  const [tab, setTab] = useState<'pending' | 'handled'>('pending');
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<ReturnType<typeof normalizeDetail> | null>(null);
  const [detailId, setDetailId] = useState('');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/approvals', { params: { tab } });
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '审批列表加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (item: AnyRecord) => {
    const id = String(item.id ?? offerIdOf(item));
    setDetailId(String(offerIdOf(item) ?? id));
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await http.get(`/admin/approvals/${item.id ?? id}`);
      setDetail(normalizeDetail(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '审批详情加载失败'));
    } finally {
      setDetailLoading(false);
    }
  };

  const submitDecision = async (action: 'approve' | 'reject' | 'return') => {
    if (!detailId) return;
    if (action !== 'approve' && !comment.trim()) {
      toast.warning('驳回或退回时请填写审批意见');
      return;
    }
    setSaving(true);
    try {
      await http.post(`/admin/offers/${detailId}/${action}`, { comment: comment || undefined });
      toast.success(action === 'approve' ? '已通过审批' : action === 'reject' ? '已驳回' : '已退回修改');
      setComment('');
      setDetailOpen(false);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '审批操作失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Offer 审批"
        description="处理待审批 Offer，查看历史审批记录"
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin/offers"><ClipboardCheck className="size-4" /> Offer 列表</Link>
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as 'pending' | 'handled')}>
        <TabsList>
          <TabsTrigger value="pending">待我审批</TabsTrigger>
          <TabsTrigger value="handled">已处理</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6"><LoadingBlock /></div>
          ) : items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={tab === 'pending' ? '暂无待审批 Offer' : '暂无已处理记录'}
                description={tab === 'pending' ? '所有 Offer 审批都已处理完毕' : '通过或驳回的 Offer 会出现在这里'}
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Offer 编号</TableHead>
                  <TableHead>候选人</TableHead>
                  <TableHead>职位</TableHead>
                  <TableHead>薪资</TableHead>
                  <TableHead>入职日期</TableHead>
                  <TableHead>提交时间</TableHead>
                  <TableHead>审批状态</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const offer = item.offer ?? item;
                  const candidate = item.candidate ?? offer.candidate ?? {};
                  const job = item.job ?? offer.job ?? {};
                  const status = (offer.approvalStatus ?? item.approvalStatus ?? 'pending_approval') as OfferApprovalStatus;
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs">{offer.offerNo ?? item.offerNo ?? '-'}</TableCell>
                      <TableCell>{candidate.name ?? item.candidateName ?? '-'}</TableCell>
                      <TableCell>{job.title ?? item.jobTitle ?? '-'}</TableCell>
                      <TableCell>{fmtMoney(offer.salary ?? item.salary)}<span className="text-xs text-muted-foreground"> {offer.salaryPeriod ?? item.salaryPeriod ?? '元/月'}</span></TableCell>
                      <TableCell>{fmtDate(offer.startDate ?? item.startDate)}</TableCell>
                      <TableCell className="text-muted-foreground">{fmtDateTime(offer.submittedAt ?? item.submittedAt ?? offer.updatedAt)}</TableCell>
                      <TableCell>
                        <Badge variant={status === 'rejected' ? 'destructive' : status === 'pending_approval' ? 'secondary' : 'default'}>
                          {OFFER_APPROVAL_STATUS_LABELS[status] ?? status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => void openDetail(item)}>
                          <Eye className="size-4" /> {tab === 'pending' ? '审批' : '查看'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>审批详情</DialogTitle>
            <DialogDescription>核对 Offer 信息后执行通过、驳回或退回。</DialogDescription>
          </DialogHeader>
          {detailLoading ? (
            <LoadingBlock />
          ) : detail ? (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Offer 编号" value={detail.offer.offerNo} mono />
                <Field label="候选人" value={detail.candidate.name ?? detail.offer.candidateName} />
                <Field label="应聘职位" value={detail.job.title ?? detail.offer.jobTitle} />
                <Field label="薪资" value={`${fmtMoney(detail.offer.salary)} ${detail.offer.salaryPeriod ?? '元/月'}`} />
                <Field label="入职日期" value={fmtDate(detail.offer.startDate)} />
                <Field label="Offer 有效期" value={detail.offer.validDays ? `${detail.offer.validDays} 天` : undefined} />
                <Field label="审批状态" value={OFFER_APPROVAL_STATUS_LABELS[(detail.offer.approvalStatus ?? 'pending_approval') as OfferApprovalStatus]} />
                <Field label="创建时间" value={fmtDateTime(detail.offer.createdAt)} />
                <Field label="创建人" value={detail.offer.createdByName ?? detail.offer.createdBy} />
              </div>
              {detail.offer.conditions && (
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">录用条件</p>
                  <p className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">{detail.offer.conditions}</p>
                </div>
              )}
              {detail.offer.remark && (
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">备注</p>
                  <p className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">{detail.offer.remark}</p>
                </div>
              )}
              {tab === 'pending' && can('offer.approve') && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <Label>审批意见</Label>
                    <Textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="驳回或退回时必须填写意见" />
                  </div>
                </>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">审批详情加载失败。</p>
          )}
          <DialogFooter>
            {tab === 'pending' && can('offer.approve') ? (
              <div className="flex w-full flex-wrap justify-end gap-2">
                <Button variant="outline" disabled={saving} onClick={() => void submitDecision('return')}>
                  <Undo2 className="size-4" /> 退回
                </Button>
                <Button variant="destructive" disabled={saving} onClick={() => void submitDecision('reject')}>
                  <ThumbsDown className="size-4" /> 驳回
                </Button>
                <Button disabled={saving} onClick={() => void submitDecision('approve')}>
                  <ThumbsUp className="size-4" /> 通过
                </Button>
              </div>
            ) : (
              <Button variant="outline" onClick={() => setDetailOpen(false)}>
                <CheckCheck className="size-4" /> 关闭
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value?: string | number; mono?: boolean }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={mono ? 'font-mono text-sm' : 'text-sm font-medium'}>{value || '—'}</p>
    </div>
  );
}
