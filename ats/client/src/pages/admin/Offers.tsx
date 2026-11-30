import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { http, qs } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface OfferRow {
  id: string;
  offer_no: string;
  salary: number;
  salary_period: string;
  start_date: string;
  expires_at: string;
  approval_status: string;
  approval_status_label: string;
  offer_status: string;
  offer_status_label: string;
  candidate_name: string;
  job_title: string;
  company_name: string;
  created_at: string;
}

const TABS = [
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

export default function Offers() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [offerStatus, setOfferStatus] = useState(searchParams.get('offerStatus') || 'all');
  const [rows, setRows] = useState<OfferRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(searchParams.get('create') === '1');
  const [apps, setApps] = useState<{ id: string; candidate_name: string; job_title: string }[]>([]);
  const [form, setForm] = useState({
    applicationId: searchParams.get('applicationId') || '',
    salary: '', startDate: '', validDays: '7', conditions: '', remark: '',
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get(`/admin/offers?${qs({ page, pageSize: 20, offerStatus: offerStatus === 'all' ? undefined : offerStatus })}`);
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载 Offer 失败'));
    } finally {
      setLoading(false);
    }
  }, [page, offerStatus]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!open) return;
    http.get('/admin/applications', { params: { status: 'pending_hire', pageSize: 100 } })
      .then((res) => setApps(res.data.items || []))
      .catch(() => setApps([]));
  }, [open]);

  const closeDialog = (value: boolean) => {
    setOpen(value);
    if (!value) {
      const next = new URLSearchParams(searchParams);
      next.delete('create');
      next.delete('applicationId');
      setSearchParams(next, { replace: true });
    }
  };

  const create = async () => {
    if (!form.applicationId) { toast.error('请选择投递'); return; }
    if (!form.salary || !form.startDate) { toast.error('请填写薪资与入职日期'); return; }
    setBusy(true);
    try {
      const res = await http.post('/admin/offers', {
        applicationId: form.applicationId,
        salary: Number(form.salary),
        startDate: form.startDate,
        validDays: Number(form.validDays) || 7,
        conditions: form.conditions || undefined,
        remark: form.remark || undefined,
      });
      toast.success('Offer 草稿已创建');
      closeDialog(false);
      navigate(`/admin/offers/${res.data.id}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '创建失败'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Offer 管理"
        description="草稿编辑、提交审批、发送与候选人确认；过期由定时任务与读取兜底处理。"
        actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />新建 Offer</Button>}
      />

      <div className="flex gap-1 overflow-x-auto border-b border-border pb-1">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs ${offerStatus === tab.value ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-slate-100'}`}
            onClick={() => { setOfferStatus(tab.value); setPage(1); }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <Card className="border-border/80 shadow-none">
        <CardContent className="p-3">
          {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="暂无 Offer" description="从待录用投递发起 Offer。" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Offer 编号</TableHead>
                      <TableHead>候选人</TableHead>
                      <TableHead>职位 / 公司</TableHead>
                      <TableHead>薪资</TableHead>
                      <TableHead>审批</TableHead>
                      <TableHead>流程</TableHead>
                      <TableHead>有效期至</TableHead>
                      <TableHead>创建时间</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id} className="cursor-pointer" onClick={() => navigate(`/admin/offers/${row.id}`)}>
                        <TableCell className="font-mono text-xs">{row.offer_no}</TableCell>
                        <TableCell className="text-sm">{row.candidate_name}</TableCell>
                        <TableCell>
                          <div className="text-sm">{row.job_title}</div>
                          <div className="text-[11px] text-muted-foreground">{row.company_name}</div>
                        </TableCell>
                        <TableCell className="text-sm tabular-nums">{fmtMoney(row.salary)} {row.salary_period}</TableCell>
                        <TableCell><StatusBadge value={row.approval_status} label={row.approval_status_label} /></TableCell>
                        <TableCell><StatusBadge value={row.offer_status} label={row.offer_status_label} /></TableCell>
                        <TableCell className="text-xs text-muted-foreground">{fmtDateTime(row.expires_at)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{fmtDateTime(row.created_at)}</TableCell>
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

      <Dialog open={open} onOpenChange={closeDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>新建 Offer</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">投递（待录用）</Label>
              <Select value={form.applicationId} onValueChange={(v) => {
                const app = apps.find((a) => a.id === v);
                setForm({ ...form, applicationId: v });
                if (app) toast.info(`已选择 ${app.candidate_name} · ${app.job_title}`);
              }}>
                <SelectTrigger><SelectValue placeholder="选择待录用投递" /></SelectTrigger>
                <SelectContent>
                  {apps.map((a) => <SelectItem key={a.id} value={a.id}>{a.candidate_name} · {a.job_title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label className="mb-1 block text-xs">薪资金额</Label><Input type="number" value={form.salary} onChange={(e) => setForm({ ...form, salary: e.target.value })} placeholder="如 25000" /></div>
            <div><Label className="mb-1 block text-xs">入职日期</Label><Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">有效期（天）</Label><Input type="number" value={form.validDays} onChange={(e) => setForm({ ...form, validDays: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">默认薪资单位</Label><Input value="元/月（可在详情调整）" disabled /></div>
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">附加条件</Label><Textarea rows={2} value={form.conditions} onChange={(e) => setForm({ ...form, conditions: e.target.value })} /></div>
            <div className="sm:col-span-2"><Label className="mb-1 block text-xs">备注</Label><Textarea rows={2} value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => closeDialog(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void create()}>{busy ? '创建中...' : '创建草稿'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
