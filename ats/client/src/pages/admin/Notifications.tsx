import { useCallback, useEffect, useState } from 'react';
import { Bell, RefreshCw } from 'lucide-react';
import { http } from '@/lib/http';
import { getApiErrorMessage } from '@/lib/api-error';
import { fmtDateTime } from '@/lib/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState, LoadingBlock } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface TemplateRow {
  id: string;
  code: string;
  name: string;
  scene: string | null;
  subject: string | null;
  body: string;
  channels: unknown;
  enabled: number;
}

interface NotificationRow {
  id: string;
  template_code: string;
  subject: string | null;
  body: string | null;
  recipient_name: string | null;
  recipient_email: string | null;
  channel: string;
  status: string;
  failure_reason: string | null;
  retry_count: number;
  created_at: string;
  application_no: string | null;
}

export default function Notifications() {
  const [tab, setTab] = useState<'templates' | 'records'>('templates');
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [records, setRecords] = useState<NotificationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('all');
  const [templateCode, setTemplateCode] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [channelStatus, setChannelStatus] = useState<{ emailConfigured: boolean; smtpHost: string | null } | null>(null);
  const [editing, setEditing] = useState<TemplateRow | null>(null);
  const [form, setForm] = useState({ subject: '', body: '', channels: [] as string[], enabled: true });
  const [busy, setBusy] = useState(false);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await http.get('/admin/notification-templates');
      setTemplates(res.data || []);
      setTemplateCode((prev) => (prev === 'all' && res.data?.length ? res.data[0].code : prev));
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载模板失败'));
    }
  }, []);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await http.get('/admin/notifications', {
        params: { page, pageSize: 20, status: status === 'all' ? undefined : status, templateCode: templateCode === 'all' ? undefined : templateCode, keyword: keyword || undefined },
      });
      setRecords(res.data.items || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载通知记录失败'));
    } finally {
      setLoading(false);
    }
  }, [page, status, templateCode, keyword]);

  useEffect(() => {
    void loadTemplates();
    http.get('/admin/notification-channel-status').then((res) => setChannelStatus(res.data)).catch(() => undefined);
  }, [loadTemplates]);

  useEffect(() => { if (tab === 'records') void loadRecords(); }, [tab, loadRecords]);

  const openEdit = (tpl: TemplateRow) => {
    setEditing(tpl);
    setForm({
      subject: tpl.subject || '',
      body: tpl.body,
      channels: Array.isArray(tpl.channels) ? tpl.channels.map(String) : [],
      enabled: Boolean(tpl.enabled),
    });
  };

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await http.put(`/admin/notification-templates/${editing.code}`, form);
      toast.success('模板已保存');
      setEditing(null);
      await loadTemplates();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const resend = async (row: NotificationRow) => {
    try {
      const res = await http.post(`/admin/notifications/${row.id}/resend`);
      if (res.data?.ok === false) toast.error(res.data.message || '重发失败');
      else toast.success('已重新发送');
      await loadRecords();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '重发失败'));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="通知管理"
        description="13 个场景模板、发送记录与失败重发；未配置 SMTP 时状态为「渠道未配置」。"
        actions={
          <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs">
            <Bell className="h-3.5 w-3.5" />
            {channelStatus?.emailConfigured ? `SMTP 已配置：${channelStatus.smtpHost}` : 'SMTP 未配置，仅站内通知'}
          </div>
        }
      />

      <div className="flex gap-1 border-b border-border pb-1">
        {[{ value: 'templates', label: '模板管理' }, { value: 'records', label: '发送记录' }].map((item) => (
          <button
            key={item.value}
            className={`rounded-md px-3 py-1.5 text-xs ${tab === item.value ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-slate-100'}`}
            onClick={() => setTab(item.value as 'templates' | 'records')}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'templates' ? (
        <Card className="border-border/80 shadow-none">
          <CardContent className="p-3">
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>模板</TableHead>
                    <TableHead>编码</TableHead>
                    <TableHead>主题</TableHead>
                    <TableHead>渠道</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {templates.map((tpl) => (
                    <TableRow key={tpl.id}>
                      <TableCell className="text-sm font-medium">{tpl.name}</TableCell>
                      <TableCell className="font-mono text-[11px]">{tpl.code}</TableCell>
                      <TableCell className="max-w-[260px] truncate text-xs text-muted-foreground">{tpl.subject || '-'}</TableCell>
                      <TableCell className="text-xs">{Array.isArray(tpl.channels) ? tpl.channels.join(' / ') : '-'}</TableCell>
                      <TableCell><StatusBadge value={tpl.enabled ? 'active' : 'disabled'} label={tpl.enabled ? '启用' : '禁用'} /></TableCell>
                      <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => openEdit(tpl)}>编辑</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border/80 shadow-none">
          <CardContent className="space-y-3 p-3">
            <div className="grid gap-2 sm:grid-cols-4">
              <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
                <SelectTrigger><SelectValue placeholder="全部状态" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部状态</SelectItem>
                  {[['sent', '已发送'], ['failed', '发送失败'], ['channel_unconfigured', '渠道未配置'], ['pending', '待发送']].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={templateCode} onValueChange={(v) => { setTemplateCode(v); setPage(1); }}>
                <SelectTrigger><SelectValue placeholder="全部模板" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部模板</SelectItem>
                  {templates.map((t) => <SelectItem key={t.code} value={t.code}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input placeholder="收件人 / 主题" value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setPage(1); }} />
              <Button variant="outline" onClick={() => { setPage(1); void loadRecords(); }}>搜索</Button>
            </div>
            {loading ? <LoadingBlock /> : records.length === 0 ? <EmptyState title="暂无通知记录" /> : (
              <>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>主题</TableHead>
                        <TableHead>收件人</TableHead>
                        <TableHead>渠道</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead>失败原因</TableHead>
                        <TableHead>时间</TableHead>
                        <TableHead className="text-right">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {records.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="max-w-[280px]">
                            <div className="truncate text-sm">{row.subject || row.template_code}</div>
                            <div className="text-[11px] text-muted-foreground">{row.application_no || '-'}</div>
                          </TableCell>
                          <TableCell className="text-xs">{row.recipient_name || '-'}<div className="text-[11px] text-muted-foreground">{row.recipient_email || '-'}</div></TableCell>
                          <TableCell className="text-xs">{row.channel === 'email' ? '邮件' : '站内'}</TableCell>
                          <TableCell><StatusBadge value={row.status} label={{ sent: '已发送', failed: '发送失败', channel_unconfigured: '渠道未配置', pending: '待发送' }[row.status] || row.status} /></TableCell>
                          <TableCell className="max-w-[220px] truncate text-[11px] text-muted-foreground">{row.failure_reason || '-'}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{fmtDateTime(row.created_at)}</TableCell>
                          <TableCell className="text-right">
                            {row.channel === 'email' ? (
                              <Button size="sm" variant="outline" onClick={() => void resend(row)}><RefreshCw className="mr-1 h-3.5 w-3.5" />重发</Button>
                            ) : null}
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
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>编辑模板 · {editing?.name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label className="mb-1 block text-xs">主题</Label><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></div>
            <div><Label className="mb-1 block text-xs">正文</Label><Textarea rows={8} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></div>
            <div>
              <Label className="mb-1 block text-xs">渠道</Label>
              <div className="flex gap-4 rounded-lg border border-border p-3 text-xs">
                {[['email', '邮件'], ['inapp', '站内通知']].map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2">
                    <Checkbox
                      checked={form.channels.includes(value)}
                      onCheckedChange={() => setForm({
                        ...form,
                        channels: form.channels.includes(value) ? form.channels.filter((c) => c !== value) : [...form.channels, value],
                      })}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: Boolean(v) })} />
              启用该模板
            </label>
            <div className="rounded-lg bg-slate-50 p-2 text-[11px] text-muted-foreground">
              可用变量：{`{{candidateName}} {{jobTitle}} {{companyName}} {{statusText}} {{actionUrl}} {{portalUrl}} {{interviewTime}} {{offerSalary}} {{offerExpireAt}}`}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>取消</Button>
            <Button disabled={busy} onClick={() => void save()}>{busy ? '保存中...' : '保存'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
