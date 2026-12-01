import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, ShieldAlert, Trash2, UserRoundX } from 'lucide-react';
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
import { fmtDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import {
  PRIVACY_REQUEST_STATUS_LABELS,
  PRIVACY_REQUEST_TYPE_LABELS,
  type PrivacyRequestStatus,
  type PrivacyRequestType,
} from '@shared/api.interface';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const statusVariant = (status?: string) => {
  if (status === 'rejected') return 'destructive' as const;
  if (status === 'completed' || status === 'approved') return 'default' as const;
  return 'secondary' as const;
};

export default function Privacy() {
  const { can } = useAuth();
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all');
  const [reviewTarget, setReviewTarget] = useState<AnyRecord | null>(null);
  const [reviewForm, setReviewForm] = useState<{ decision: 'approved' | 'rejected'; note: string }>({ decision: 'approved', note: '' });
  const [executeTarget, setExecuteTarget] = useState<AnyRecord | null>(null);
  const [executeForm, setExecuteForm] = useState<{ method: 'delete' | 'anonymize'; reason: string }>({ method: 'anonymize', reason: '' });
  const [detail, setDetail] = useState<AnyRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/privacy-requests');
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '隐私申请加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const summary: Record<string, number> = { all: items.length };
    items.forEach((item) => {
      summary[item.status] = (summary[item.status] ?? 0) + 1;
    });
    return summary;
  }, [items]);

  const filtered = useMemo(
    () => (tab === 'all' ? items : items.filter((item) => item.status === tab)),
    [items, tab],
  );

  const openReview = (item: AnyRecord) => {
    setReviewTarget(item);
    setReviewForm({ decision: 'approved', note: '' });
  };

  const submitReview = async () => {
    if (!reviewTarget) return;
    setSaving(true);
    try {
      await http.post(`/admin/privacy-requests/${reviewTarget.id}/review`, reviewForm);
      toast.success(reviewForm.decision === 'approved' ? '申请已通过' : '申请已驳回');
      setReviewTarget(null);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '审核失败'));
    } finally {
      setSaving(false);
    }
  };

  const openExecute = (item: AnyRecord) => {
    setExecuteTarget(item);
    setExecuteForm({ method: (item.type ?? 'anonymize') as 'delete' | 'anonymize', reason: '' });
  };

  const submitExecute = async () => {
    if (!executeTarget) return;
    if (!executeForm.reason.trim()) {
      toast.warning('请填写执行原因');
      return;
    }
    setSaving(true);
    try {
      await http.post(`/admin/privacy-requests/${executeTarget.id}/execute`, executeForm);
      toast.success(executeForm.method === 'delete' ? '候选人数据已删除' : '候选人数据已匿名化');
      setExecuteTarget(null);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '执行失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="隐私申请" description="审核候选人的数据删除 / 匿名化申请并执行" />

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="all">全部 ({counts.all ?? 0})</TabsTrigger>
              {Object.entries(PRIVACY_REQUEST_STATUS_LABELS).map(([status, label]) => (
                <TabsTrigger key={status} value={status}>{label} ({counts[status] ?? 0})</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <Badge variant="outline"><ShieldAlert className="mr-1 size-3" /> 执行后不可恢复</Badge>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6"><LoadingBlock /></div>
          ) : filtered.length === 0 ? (
            <div className="p-6"><EmptyState title="暂无隐私申请" description="候选人从门户提交的数据权利申请会出现在这里" /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>申请人 / 投递</TableHead>
                  <TableHead>申请类型</TableHead>
                  <TableHead>申请原因</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>审核人</TableHead>
                  <TableHead>申请时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="font-medium">{item.candidateName ?? item.candidate?.name ?? '候选人'}</div>
                      <div className="font-mono text-xs text-muted-foreground">{item.applicationNo ?? item.application?.applicationNo ?? item.applicationId ?? ''}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={item.type === 'delete' ? 'destructive' : 'secondary'}>
                        {PRIVACY_REQUEST_TYPE_LABELS[item.type as PrivacyRequestType] ?? item.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-64 truncate" title={item.reason}>{item.reason || '—'}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(item.status)}>
                        {PRIVACY_REQUEST_STATUS_LABELS[item.status as PrivacyRequestStatus] ?? item.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{item.reviewedByName ?? item.reviewedBy ?? '—'}</TableCell>
                    <TableCell className="text-muted-foreground">{fmtDateTime(item.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setDetail(item)}>
                          <Eye className="size-4" />
                        </Button>
                        {item.status === 'pending' && can('privacy.manage') && (
                          <Button size="sm" variant="outline" onClick={() => openReview(item)}>审核</Button>
                        )}
                        {item.status === 'approved' && can('privacy.manage') && (
                          <Button size="sm" variant="destructive" onClick={() => openExecute(item)}>执行</Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(reviewTarget)} onOpenChange={(open) => !open && setReviewTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>审核隐私申请</DialogTitle>
            <DialogDescription>
              {reviewTarget?.candidateName ?? '候选人'} · {PRIVACY_REQUEST_TYPE_LABELS[reviewTarget?.type as PrivacyRequestType] ?? ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>审核结果</Label>
              <Select
                value={reviewForm.decision}
                onValueChange={(value) => setReviewForm((prev) => ({ ...prev, decision: value as 'approved' | 'rejected' }))}
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="approved">通过</SelectItem>
                  <SelectItem value="rejected">驳回</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>审核意见</Label>
              <Textarea value={reviewForm.note} onChange={(event) => setReviewForm((prev) => ({ ...prev, note: event.target.value }))} placeholder="审核意见（可选）" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReviewTarget(null)}>取消</Button>
            <Button onClick={() => void submitReview()} disabled={saving}>{saving ? '提交中…' : '确认审核'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(executeTarget)} onOpenChange={(open) => !open && setExecuteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>执行隐私处理</DialogTitle>
            <DialogDescription>数据删除后不可恢复，请谨慎操作。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>处理方式</Label>
              <Select
                value={executeForm.method}
                onValueChange={(value) => setExecuteForm((prev) => ({ ...prev, method: value as 'delete' | 'anonymize' }))}
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="anonymize">匿名化</SelectItem>
                  <SelectItem value="delete">彻底删除</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>执行原因 *</Label>
              <Textarea value={executeForm.reason} onChange={(event) => setExecuteForm((prev) => ({ ...prev, reason: event.target.value }))} placeholder="记录执行原因，将写入审计日志" />
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
              {executeForm.method === 'delete' ? <Trash2 className="mt-0.5 size-3.5" /> : <UserRoundX className="mt-0.5 size-3.5" />}
              {executeForm.method === 'delete'
                ? '将删除候选人敏感数据与简历文件，操作不可恢复。'
                : '将保留投递记录，但姓名、手机、邮箱等敏感字段将被匿名化。'}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setExecuteTarget(null)}>取消</Button>
            <Button variant="destructive" onClick={() => void submitExecute()} disabled={saving}>{saving ? '执行中…' : '确认执行'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>申请详情</DialogTitle>
            <DialogDescription>{PRIVACY_REQUEST_TYPE_LABELS[detail?.type as PrivacyRequestType] ?? ''}申请</DialogDescription>
          </DialogHeader>
          {detail && (
            <div className="space-y-3 text-sm">
              <Field label="申请人" value={detail.candidateName ?? detail.candidate?.name} />
              <Field label="投递编号" value={detail.applicationNo ?? detail.applicationId} />
              <Field label="申请原因" value={detail.reason} />
              <Field label="申请时间" value={fmtDateTime(detail.createdAt)} />
              <Field label="审核人" value={detail.reviewedByName ?? detail.reviewedBy} />
              <Field label="审核时间" value={detail.reviewedAt ? fmtDateTime(detail.reviewedAt) : undefined} />
              <Field label="处理结果" value={detail.resultNote} />
              <Field label="状态" value={PRIVACY_REQUEST_STATUS_LABELS[detail.status as PrivacyRequestStatus] ?? detail.status} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetail(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-4 border-b pb-2 last:border-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right break-all">{value || '—'}</span>
    </div>
  );
}
