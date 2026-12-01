import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download, Link2, Plus, QrCode, RotateCw, XCircle } from 'lucide-react';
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
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { copyText, fmtDate, fmtDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth';

type AnyRecord = Record<string, any>;

const normalizeList = (raw: any): AnyRecord[] => {
  if (Array.isArray(raw)) return raw;
  const items = raw?.items ?? raw?.list ?? raw?.rows ?? raw?.data ?? [];
  return Array.isArray(items) ? items : [];
};

const linkStatus = (link: AnyRecord) => {
  if (link?.status === 'closed') return { label: '已关闭', variant: 'destructive' as const };
  const expiresAt = new Date(link?.expiresAt ?? link?.expires_at ?? '').getTime();
  if (!Number.isNaN(expiresAt) && expiresAt < Date.now()) return { label: '已过期', variant: 'destructive' as const };
  return { label: '生效中', variant: 'default' as const };
};

const linkUrl = (token: string) => `${window.location.origin}/apply/${token}`;

export default function Links() {
  const { can } = useAuth();
  const [items, setItems] = useState<AnyRecord[]>([]);
  const [jobs, setJobs] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ jobId: '', channel: '官网', campaign: '', validDays: '90' });
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<AnyRecord | null>(null);
  const [extendTarget, setExtendTarget] = useState<AnyRecord | null>(null);
  const [extendDays, setExtendDays] = useState('30');
  const qrRef = useRef<HTMLCanvasElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/links');
      setItems(normalizeList(res.data));
    } catch (error) {
      toast.error(getApiErrorMessage(error, '投递链接加载失败'));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const fetchJobs = async () => {
      try {
        const res = await http.get('/admin/jobs');
        setJobs(normalizeList(res.data));
      } catch {
        // ignore
      }
    };
    void fetchJobs();
  }, []);

  const submit = async () => {
    if (!form.jobId) {
      toast.warning('请选择职位');
      return;
    }
    setSaving(true);
    try {
      await http.post('/admin/links', {
        jobId: form.jobId,
        channel: form.channel || undefined,
        campaign: form.campaign || undefined,
        validDays: Number(form.validDays) || 90,
      });
      toast.success('投递链接已生成');
      setCreateOpen(false);
      setForm({ jobId: '', channel: '官网', campaign: '', validDays: '90' });
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '生成失败'));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (token: string) => {
    await copyText(linkUrl(token));
    toast.success('链接已复制');
  };

  const handleExtend = async () => {
    if (!extendTarget) return;
    setSaving(true);
    try {
      await http.patch(`/admin/links/${extendTarget.id}`, { action: 'extend', days: Number(extendDays) || 30 });
      toast.success('有效期已延长');
      setExtendTarget(null);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '延长失败'));
    } finally {
      setSaving(false);
    }
  };

  const handleClose = async (link: AnyRecord) => {
    if (!window.confirm('关闭后该链接将无法继续投递，确认关闭？')) return;
    try {
      await http.patch(`/admin/links/${link.id}`, { action: 'close' });
      toast.success('链接已关闭');
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, '关闭失败'));
    }
  };

  const downloadQr = () => {
    const canvas = qrRef.current;
    if (!canvas) return;
    const anchor = document.createElement('a');
    anchor.href = canvas.toDataURL('image/png');
    anchor.download = `apply-link-${preview?.token ?? 'qr'}.png`;
    anchor.click();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="投递链接"
        description="为职位生成专属投递链接与二维码，追踪渠道效果"
        actions={
          can('link.manage') ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> 生成链接
            </Button>
          ) : null
        }
      />

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6"><LoadingBlock /></div>
          ) : items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="暂无投递链接"
                description="为在招职位生成专属链接，候选人通过链接投递"
                action={can('link.manage') ? <Button variant="outline" onClick={() => setCreateOpen(true)}>生成第一个链接</Button> : null}
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>职位 / 公司</TableHead>
                  <TableHead>渠道</TableHead>
                  <TableHead>活动</TableHead>
                  <TableHead>投递地址</TableHead>
                  <TableHead>提交数</TableHead>
                  <TableHead>有效期至</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>创建时间</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((link) => {
                  const token = link.token ?? link.applyToken ?? '';
                  const status = linkStatus(link);
                  return (
                    <TableRow key={link.id}>
                      <TableCell>
                        <div className="font-medium">{link.jobTitle ?? link.job?.title ?? '-'}</div>
                        <div className="text-xs text-muted-foreground">{link.companyName ?? link.company?.name ?? '-'}</div>
                      </TableCell>
                      <TableCell>{link.channel ?? '—'}</TableCell>
                      <TableCell>{link.campaign ?? '—'}</TableCell>
                      <TableCell>
                        <button type="button" className="flex max-w-52 items-center gap-1 truncate font-mono text-xs text-primary hover:underline" onClick={() => void handleCopy(token)}>
                          <Link2 className="size-3 shrink-0" />
                          <span className="truncate">{linkUrl(token)}</span>
                        </button>
                      </TableCell>
                      <TableCell><Badge variant="secondary">{link.submitCount ?? 0}</Badge></TableCell>
                      <TableCell className="text-muted-foreground">{fmtDate(link.expiresAt)}</TableCell>
                      <TableCell><Badge variant={status.variant}>{status.label}</Badge></TableCell>
                      <TableCell className="text-muted-foreground">{fmtDateTime(link.createdAt)}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => setPreview(link)}>
                            <QrCode className="size-4" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => void handleCopy(token)}>
                            <Copy className="size-4" />
                          </Button>
                          {can('link.manage') && link.status !== 'closed' && (
                            <>
                              <Button variant="ghost" size="sm" onClick={() => { setExtendTarget(link); setExtendDays('30'); }}>
                                <RotateCw className="size-4" />
                              </Button>
                              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void handleClose(link)}>
                                <XCircle className="size-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>生成投递链接</DialogTitle>
            <DialogDescription>选择职位并设置渠道，生成唯一投递地址与二维码。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>职位</Label>
              <Select value={form.jobId} onValueChange={(value) => setForm((prev) => ({ ...prev, jobId: value }))}>
                <SelectTrigger className="w-full"><SelectValue placeholder="选择在招职位" /></SelectTrigger>
                <SelectContent>
                  {jobs.map((job) => (
                    <SelectItem key={job.id} value={job.id}>{job.title}{job.companyName ? ` · ${job.companyName}` : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>渠道</Label>
                <Select value={form.channel} onValueChange={(value) => setForm((prev) => ({ ...prev, channel: value }))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {['官网', '招聘平台', '内推', '校园招聘', '社交媒体', '其他'].map((channel) => (
                      <SelectItem key={channel} value={channel}>{channel}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>有效期（天）</Label>
                <Input type="number" min={1} value={form.validDays} onChange={(event) => setForm((prev) => ({ ...prev, validDays: event.target.value }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>活动名称</Label>
              <Input value={form.campaign} onChange={(event) => setForm((prev) => ({ ...prev, campaign: event.target.value }))} placeholder="例如：2026 春季校招" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>取消</Button>
            <Button onClick={() => void submit()} disabled={saving}>{saving ? '生成中…' : '生成链接'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>投递二维码</DialogTitle>
            <DialogDescription>{preview?.jobTitle ?? preview?.job?.title ?? '职位'} · {preview?.channel ?? '默认渠道'}</DialogDescription>
          </DialogHeader>
          {preview && (
            <div className="flex flex-col items-center gap-4">
              <div className="rounded-xl border bg-white p-4">
                <QRCodeCanvas ref={qrRef} value={linkUrl(preview.token ?? preview.applyToken ?? '')} size={220} includeMargin />
              </div>
              <p className="max-w-full break-all text-center font-mono text-xs text-muted-foreground">
                {linkUrl(preview.token ?? preview.applyToken ?? '')}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => void handleCopy(preview?.token ?? preview?.applyToken ?? '')}>
              <Copy className="size-4" /> 复制链接
            </Button>
            <Button onClick={downloadQr}><Download className="size-4" /> 下载二维码</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(extendTarget)} onOpenChange={(open) => !open && setExtendTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>延长有效期</DialogTitle>
            <DialogDescription>在现有到期时间基础上延长天数。</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>延长天数</Label>
            <Input type="number" min={1} value={extendDays} onChange={(event) => setExtendDays(event.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setExtendTarget(null)}>取消</Button>
            <Button onClick={() => void handleExtend()} disabled={saving}>{saving ? '处理中…' : '确认延长'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
