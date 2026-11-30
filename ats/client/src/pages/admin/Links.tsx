import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download, Link2, Plus } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { copyText, fmtDate } from '@/lib/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface LinkRow {
  id: string;
  token: string;
  job_id: string;
  job_title: string;
  company_name: string;
  channel: string | null;
  campaign: string | null;
  expires_at: string;
  status: string;
  submit_count: number;
  public_url: string;
}

export default function Links() {
  const [rows, setRows] = useState<LinkRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState<{ id: string; title: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ jobId: '', channel: '官网', campaign: '', validDays: '90' });
  const [busy, setBusy] = useState(false);
  const [qrLink, setQrLink] = useState<LinkRow | null>(null);
  const qrRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get(`/admin/links?page=${page}&pageSize=20`);
      setRows(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载链接失败'));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    http.get('/admin/jobs', { params: { status: 'open', pageSize: 100 } })
      .then((res) => setJobs(res.data.items || []))
      .catch(() => undefined);
  }, []);

  const create = async () => {
    if (!form.jobId) { toast.error('请选择职位'); return; }
    setBusy(true);
    try {
      const res = await http.post('/admin/links', {
        jobId: form.jobId,
        channel: form.channel || undefined,
        campaign: form.campaign || undefined,
        validDays: Number(form.validDays) || 90,
      });
      toast.success('投递链接已生成');
      setOpen(false);
      await load();
      const created = rows.find((r) => r.id === res.data.id);
      if (created) setQrLink(created);
      else setQrLink({
        id: res.data.id, token: res.data.token, job_id: form.jobId, job_title: '', company_name: '',
        channel: form.channel, campaign: form.campaign, expires_at: res.data.expiresAt, status: 'active',
        submit_count: 0, public_url: res.data.publicUrl,
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err, '生成失败'));
    } finally {
      setBusy(false);
    }
  };

  const action = async (row: LinkRow, actionType: 'extend' | 'close') => {
    if (!window.confirm(actionType === 'close' ? `确认关闭「${row.job_title}」的这条链接？` : `确认延长「${row.job_title}」链接 30 天？`)) return;
    try {
      await http.patch(`/admin/links/${row.id}`, { action: actionType, days: 30 });
      toast.success('操作成功');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '操作失败'));
    }
  };

  const downloadQr = () => {
    const canvas = qrRef.current?.querySelector('canvas');
    if (!canvas || !qrLink) return;
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = `${qrLink.job_title || 'apply'}-qr.png`;
    link.click();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="投递链接"
        description="按职位生成带渠道/活动参数的专属链接与二维码，默认 90 天有效。"
        actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />生成链接</Button>}
      />

      <Card className="border-border/80 shadow-none">
        <CardContent className="p-3">
          {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="暂无投递链接" description="为在招职位生成第一条链接。" /> : (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>职位 / 公司</TableHead>
                      <TableHead>渠道</TableHead>
                      <TableHead>活动</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>投递量</TableHead>
                      <TableHead>有效期至</TableHead>
                      <TableHead className="text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="text-sm font-medium">{row.job_title}</div>
                          <div className="text-[11px] text-muted-foreground">{row.company_name}</div>
                        </TableCell>
                        <TableCell className="text-xs">{row.channel || '-'}</TableCell>
                        <TableCell className="text-xs">{row.campaign || '-'}</TableCell>
                        <TableCell><StatusBadge value={row.status} label={row.status === 'active' ? '生效中' : row.status === 'closed' ? '已关闭' : '已过期'} /></TableCell>
                        <TableCell className="text-sm tabular-nums">{row.submit_count}</TableCell>
                        <TableCell className="text-xs">{fmtDate(row.expires_at)}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="outline" onClick={() => setQrLink(row)}><Link2 className="h-3.5 w-3.5" /></Button>
                            {row.status === 'active' ? <Button size="sm" variant="outline" onClick={() => void action(row, 'extend')}>延长</Button> : null}
                            {row.status === 'active' ? <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => void action(row, 'close')}>关闭</Button> : null}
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>生成投递链接</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="mb-1 block text-xs">职位（仅在招）</Label>
              <Select value={form.jobId} onValueChange={(v) => setForm({ ...form, jobId: v })}>
                <SelectTrigger><SelectValue placeholder="选择职位" /></SelectTrigger>
                <SelectContent>{jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label className="mb-1 block text-xs">渠道</Label><Input value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} placeholder="官网 / 内推 / 招聘平台" /></div>
            <div><Label className="mb-1 block text-xs">活动参数</Label><Input value={form.campaign} onChange={(e) => setForm({ ...form, campaign: e.target.value })} placeholder="如 秋招2026" /></div>
            <div><Label className="mb-1 block text-xs">有效期（天）</Label><Input type="number" value={form.validDays} onChange={(e) => setForm({ ...form, validDays: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button disabled={busy} onClick={() => void create()}>{busy ? '生成中...' : '生成链接'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(qrLink)} onOpenChange={(o) => { if (!o) setQrLink(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>投递二维码</DialogTitle></DialogHeader>
          {qrLink ? (
            <div className="space-y-3 text-center">
              <div ref={qrRef} className="mx-auto inline-block rounded-xl border border-border bg-white p-3">
                <QRCodeCanvas value={qrLink.public_url} size={180} level="M" includeMargin />
              </div>
              <div className="break-all rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-muted-foreground">{qrLink.public_url}</div>
              <div className="text-[11px] text-muted-foreground">{qrLink.job_title} · 有效期至 {fmtDate(qrLink.expires_at)}</div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button variant="outline" onClick={() => { void copyText(qrLink.public_url); toast.success('链接已复制'); }}><Copy className="mr-1 h-4 w-4" />复制链接</Button>
                <Button variant="outline" onClick={downloadQr}><Download className="mr-1 h-4 w-4" />下载二维码</Button>
              </div>
            </div>
          ) : null}
          <DialogFooter><Button variant="outline" onClick={() => setQrLink(null)}>关闭</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
