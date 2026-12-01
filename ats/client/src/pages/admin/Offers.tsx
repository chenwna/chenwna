import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock3, Plus } from 'lucide-react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  OFFER_FLOW_STATUS_LABELS,
  OFFER_APPROVAL_STATUS_LABELS,
  type OfferApprovalStatus,
  type OfferFlowStatus,
} from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const FLOW_TABS = [
  { value: 'all', label: '全部' },
  { value: 'draft', label: '草稿' },
  { value: 'pending_approval', label: '待审批' },
  { value: 'approved', label: '已通过' },
  { value: 'sent', label: '已发送' },
  { value: 'candidate_confirmed', label: '已确认' },
  { value: 'expired', label: '已过期' },
  { value: 'archived', label: '已归档' },
  { value: 'cancelled', label: '已取消' },
];

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const flowStatus = (offer: AnyRecord) =>
  (offer?.offerStatus ?? offer?.offer_status ?? offer?.approvalStatus ?? offer?.approval_status ?? 'draft') as OfferFlowStatus;

const variant = (status: OfferFlowStatus) => {
  if (['cancelled', 'expired', 'rejected'].includes(status)) return 'destructive' as const;
  if (['approved', 'sent', 'candidate_confirmed'].includes(status)) return 'default' as const;
  if (status === 'pending_approval') return 'secondary' as const;
  return 'outline' as const;
};

const blankForm = {
  applicationId: '',
  salary: '',
  salaryPeriod: '元/月',
  startDate: '',
  validDays: '7',
  conditions: '',
  remark: '',
};

export default function Offers() {
  const { can } = useAuth();
  const [status, setStatus] = useState('all');
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blankForm);
  const [saving, setSaving] = useState(false);
  const [expiring, setExpiring] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/offers', {
        params: status === 'all' ? undefined : { status },
      });
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Offer 列表加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const summary: Record<string, number> = { total: items.length };
    items.forEach((item) => {
      const key = flowStatus(item);
      summary[key] = (summary[key] ?? 0) + 1;
    });
    return summary;
  }, [items]);

  const submit = async () => {
    if (!form.applicationId || !form.salary || !form.startDate) {
      toast.warning('请填写投递 ID、薪资与入职日期');
      return;
    }
    setSaving(true);
    try {
      await http.post('/admin/offers', {
        applicationId: form.applicationId,
        salary: Number(form.salary),
        salaryPeriod: form.salaryPeriod,
        startDate: form.startDate,
        validDays: Number(form.validDays) || 7,
        conditions: form.conditions || undefined,
        remark: form.remark || undefined,
      });
      toast.success('Offer 草稿已创建');
      setOpen(false);
      setForm(blankForm);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Offer 创建失败'));
    } finally {
      setSaving(false);
    }
  };

  const expireNow = async () => {
    setExpiring(true);
    try {
      await http.post('/admin/offers/expire-now');
      toast.success('已处理到期的 Offer');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '过期处理失败'));
    } finally {
      setExpiring(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Offer 管理"
        description="创建、审批、发送与归档录用通知"
        actions={
          can('offer.manage') ? (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => void expireNow()} disabled={expiring}>
                <Clock3 className="size-4" /> {expiring ? '处理中…' : '立即处理过期'}
              </Button>
              <Button onClick={() => { setForm(blankForm); setOpen(true); }}>
                <Plus className="size-4" /> 新建 Offer
              </Button>
            </div>
          ) : null
        }
      />

      <Tabs value={status} onValueChange={setStatus}>
        <TabsList className="h-auto flex-wrap justify-start">
          {FLOW_TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
              {tab.value !== 'all' && counts[tab.value] ? ` (${counts[tab.value]})` : ''}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6"><LoadingBlock /></div>
          ) : items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="暂无 Offer"
                description="在投递详情页或此处创建 Offer 草稿"
                action={can('offer.manage') ? <Button variant="outline" onClick={() => setOpen(true)}>新建 Offer</Button> : null}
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
                  <TableHead>有效期</TableHead>
                  <TableHead>审批状态</TableHead>
                  <TableHead>流转状态</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((offer) => {
                  const current = flowStatus(offer);
                  return (
                    <TableRow key={offer.id}>
                      <TableCell className="font-mono text-xs">{offer.offerNo ?? offer.offer_no ?? '-'}</TableCell>
                      <TableCell>
                        <div className="font-medium">{offer.candidateName ?? offer.candidate?.name ?? '-'}</div>
                        <div className="font-mono text-xs text-muted-foreground">{offer.applicationNo ?? offer.application?.applicationNo ?? ''}</div>
                      </TableCell>
                      <TableCell>{offer.jobTitle ?? offer.job?.title ?? '-'}</TableCell>
                      <TableCell>
                        {fmtMoney(offer.salary)}
                        <span className="text-xs text-muted-foreground"> {offer.salaryPeriod ?? '元/月'}</span>
                      </TableCell>
                      <TableCell>{fmtDate(offer.startDate)}</TableCell>
                      <TableCell>
                        <div>{offer.validDays ? `${offer.validDays} 天` : '—'}</div>
                        <div className="text-xs text-muted-foreground">{fmtDate(offer.expiresAt)}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {OFFER_APPROVAL_STATUS_LABELS[offer.approvalStatus as OfferApprovalStatus] ?? offer.approvalStatus ?? '-'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={variant(current)}>
                          {OFFER_FLOW_STATUS_LABELS[current] ?? current}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{fmtDateTime(offer.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" asChild>
                          <Link to={`/admin/offers/${offer.id}`}>详情</Link>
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>新建 Offer</DialogTitle>
            <DialogDescription>创建草稿后需提交审批，通过后发送给候选人。</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>投递 ID</Label>
              <Input value={form.applicationId} onChange={(event) => setForm((prev) => ({ ...prev, applicationId: event.target.value }))} placeholder="从投递详情复制 ID" />
            </div>
            <div className="space-y-1.5">
              <Label>薪资</Label>
              <Input type="number" value={form.salary} onChange={(event) => setForm((prev) => ({ ...prev, salary: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>薪资周期</Label>
              <Select value={form.salaryPeriod} onValueChange={(value) => setForm((prev) => ({ ...prev, salaryPeriod: value }))}>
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
              <Input type="date" value={form.startDate} onChange={(event) => setForm((prev) => ({ ...prev, startDate: event.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>有效期（天）</Label>
              <Input type="number" min={1} value={form.validDays} onChange={(event) => setForm((prev) => ({ ...prev, validDays: event.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>录用条件</Label>
              <Textarea value={form.conditions} onChange={(event) => setForm((prev) => ({ ...prev, conditions: event.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>备注</Label>
              <Textarea value={form.remark} onChange={(event) => setForm((prev) => ({ ...prev, remark: event.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>取消</Button>
            <Button onClick={() => void submit()} disabled={saving}>{saving ? '创建中…' : '创建草稿'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
